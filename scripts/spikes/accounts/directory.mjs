import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// Local account trial. Credentials are confined to the disposable database.
// Authentication alone never provisions a trusted messaging device.
const salt = () => randomBytes(16);
const deny = () => { throw Error('DENIED'); };
export const username = value => {
  if (typeof value !== 'string' || !/^[a-z0-9._-]{3,48}$/i.test(value)) deny();
  return value.toLowerCase();
};
let hashing = 0;
async function derive(password, nonce) {
  if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 256 || hashing >= 2) deny();
  hashing++;
  try {
    return await new Promise((resolve, reject) => argon2('argon2id', {
      message: password, nonce, parallelism: 1, tagLength: 32, memory: 19 * 1024, passes: 2,
    }, (error, output) => error ? reject(error) : resolve(output)));
  } finally { hashing--; }
}
export async function verifier(password) {
  if (typeof password !== 'string' || [...password].length < 15) deny();
  const nonce = salt();
  return { nonce, digest: await derive(password, nonce) };
}

async function transaction(pool, action) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export async function directory(pool) {
  const fallback = await verifier(randomBytes(32).toString('base64url'));
  await pool.query(`
    CREATE TABLE managed.trial_credentials (
      account uuid PRIMARY KEY REFERENCES managed.accounts(id),
      nonce bytea NOT NULL, digest bytea NOT NULL,
      deadline timestamptz, claimed boolean NOT NULL DEFAULT false
    );
    CREATE TABLE managed.trial_events (
      actor uuid NOT NULL, target uuid NOT NULL, action text NOT NULL,
      happened_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
  `);
  const audit = (client, actor, target, action) => client.query(
    'INSERT INTO managed.trial_events(actor,target,action) VALUES ($1,$2,$3)', [actor, target, action]);

  async function check(client, principal, admin = false) {
    if (!principal || (admin && !principal.admin)) deny();
    const result = await client.query(
      'SELECT id FROM managed.accounts WHERE id=$1 AND generation=$2 AND enabled AND is_admin=$3 FOR SHARE',
      [principal.id, principal.generation, principal.admin]);
    if (result.rowCount !== 1) deny();
  }

  async function create(client, name, password, admin) {
    const { rows: [user] } = await client.query(
      'INSERT INTO managed.accounts(login,enabled,is_admin,administrator_id,conversation_id) ' +
      'VALUES ($1,true,$2,$3,CASE WHEN $2 THEN NULL ELSE gen_random_uuid() END) RETURNING id',
      [name, !admin, admin?.id ?? null]);
    await client.query('INSERT INTO managed.trial_credentials(account,nonce,digest,deadline) ' +
      "VALUES ($1,$2,$3,CASE WHEN $4 THEN clock_timestamp()+interval '24 hours' END)",
      [user.id, password.nonce, password.digest, !!admin]);
    await audit(client, admin?.id ?? user.id, user.id, admin ? 'provision' : 'bootstrap');
    return user.id;
  }

  return {
    bootstrap: password => transaction(pool, client => create(client, 'admin', password, null)),
    enroll(room, participants, validate) {
      return transaction(pool, async client => {
        await client.query('SELECT id FROM managed.accounts WHERE id=$1 OR conversation_id=$2 ORDER BY id FOR UPDATE',
          [participants[0].actor.id, room]);
        for (const { actor, device } of participants) {
          await check(client, actor);
          await client.query('INSERT INTO managed.devices(id,account_id,authorized) VALUES ($1,$2,true)', [device, actor.id]);
          await client.query('SELECT managed.enroll_future($1,$2,$3,$4)', [actor.id, actor.generation, device, room]);
        }
        validate();
      });
    },
    revoke: devices => pool.query('UPDATE managed.devices SET authorized=false WHERE id=ANY($1::uuid[])', [devices]),
    async checkDevices(room, peers) {
      const [a, b] = peers;
      const result = await pool.query('SELECT managed.can_access($1,$2,$3,$7) AND managed.can_access($4,$5,$6,$7) AS ok',
        [a.actor.id, a.actor.generation, a.device, b.actor.id, b.actor.generation, b.device, room]);
      if (!result.rows[0]?.ok) deny();
    },
    async authenticate(name, password) {
      const { rows: [row] } = await pool.query(
        'SELECT a.id, a.enabled, a.generation, a.is_admin AS admin, c.nonce, c.digest, ' +
        'c.deadline IS NOT NULL AS temporary FROM managed.accounts a ' +
        'JOIN managed.trial_credentials c ON c.account=a.id WHERE a.login=$1', [username(name)]);
      const candidate = await derive(password, row?.nonce ?? fallback.nonce);
      if (!timingSafeEqual(candidate, row?.digest ?? fallback.digest) || !row?.enabled) deny();
      const principal = { id: row.id, admin: row.admin, generation: row.generation, temporary: row.temporary };
      return transaction(pool, async client => {
        await check(client, principal);
        if (row.temporary) {
          const claimed = await client.query("UPDATE managed.trial_credentials SET claimed=true, " +
            "deadline=least(deadline,clock_timestamp()+interval '5 minutes') " +
            'WHERE account=$1 AND NOT claimed AND deadline>clock_timestamp() AND digest=$2', [row.id, row.digest]);
          if (claimed.rowCount !== 1) deny();
        }
        return principal;
      });
    },
    async change(principal, password) {
      if (!principal?.temporary || principal.admin) deny();
      const next = await verifier(password);
      await transaction(pool, async client => {
        const updated = await client.query('UPDATE managed.accounts SET generation=generation+1 ' +
          'WHERE id=$1 AND generation=$2 AND enabled AND NOT is_admin', [principal.id, principal.generation]);
        if (updated.rowCount !== 1) deny();
        const { rows: [old] } = await client.query('SELECT nonce,digest FROM managed.trial_credentials ' +
          'WHERE account=$1 AND claimed AND deadline>clock_timestamp() FOR UPDATE', [principal.id]);
        if (!old || timingSafeEqual(await derive(password, old.nonce), old.digest)) deny();
        const result = await client.query('UPDATE managed.trial_credentials SET nonce=$2,digest=$3,' +
          'deadline=NULL,claimed=false WHERE account=$1 AND deadline>clock_timestamp()', [principal.id, next.nonce, next.digest]);
        if (!result.rowCount) deny();
        await audit(client, principal.id, principal.id, 'change');
      });
    },
    async list(principal) {
      if (!principal || principal.temporary) deny();
      return transaction(pool, async client => {
        await check(client, principal);
        const { rows } = await client.query('SELECT id, login, enabled, conversation_id AS room ' +
          'FROM managed.accounts WHERE ' + (principal.admin ? 'administrator_id=$1' : 'id=$1') + ' ORDER BY login',
          [principal.id]);
        return { admin: principal.admin, accounts: rows };
      });
    },
    async manage(principal, command) {
      if (!principal?.admin || principal.temporary) deny();
      const { op, target } = command;
      if (!['provision', 'disable', 'enable', 'reset'].includes(op)) deny();
      const temporary = ['provision', 'reset'].includes(op) ? randomBytes(24).toString('base64url') : undefined;
      const password = temporary ? await verifier(temporary) : undefined;
      return transaction(pool, async client => {
        await check(client, principal, true);
        if (op === 'provision') {
          await create(client, username(target), password, principal);
        } else {
          const result = await client.query('UPDATE managed.accounts SET generation=generation+1, ' +
            'enabled=CASE WHEN $3 THEN enabled ELSE $4 END WHERE id=$1 AND administrator_id=$2 AND NOT is_admin',
            [target, principal.id, op === 'reset', op === 'enable']);
          if (result.rowCount !== 1) deny();
          await client.query('UPDATE managed.devices SET authorized=false WHERE account_id=$1 AND authorized', [target]);
          await client.query('DELETE FROM managed.history_requests WHERE account_id=$1', [target]);
          await client.query('DELETE FROM managed.objects WHERE account_id=$1 AND expires_at IS NOT NULL', [target]);
          if (op === 'reset') {
            const changed = await client.query('UPDATE managed.trial_credentials SET nonce=$2,digest=$3,' +
              "deadline=clock_timestamp()+interval '24 hours',claimed=false WHERE account=$1",
              [target, password.nonce, password.digest]);
            if (changed.rowCount !== 1) deny();
          }
          await audit(client, principal.id, target, op);
        }
        return { temporary };
      });
    },
  };
}
