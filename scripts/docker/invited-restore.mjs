import assert from 'node:assert/strict';

// Only for the disposable, quiescent account-browser fixture. The original source
// stays available to check a fresh target before either service accepts requests.
async function inventory(client) {
  const { rows } = await client.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='managed' ORDER BY tablename");
  const tables = rows.map(row => row.tablename);
  assert.ok(tables.includes('text_devices') && tables.includes('objects') && tables.includes('web_sessions'));
  assert.ok(tables.every(table => /^[a-z_]+$/.test(table)));
  return tables;
}

async function fingerprints(client, tables) {
  const result = [];
  for (const table of tables) {
    const { rows } = await client.query(
      "SELECT sha256(convert_to(to_jsonb(t)::text,'UTF8')) AS digest FROM managed." + table + " t ORDER BY 1");
    result.push(rows.map(row => row.digest.toString('hex')).join(''));
  }
  return result;
}

export async function restoreInvited({ pool, compose, connect, url }) {
  const db = (...args) => compose('exec', '-T', 'postgres', ...args);
  const reference = await pool.connect();
  let restored;
  try {
    await reference.query('BEGIN');
    await reference.query("SET LOCAL TIME ZONE 'UTC'");
    const tables = await inventory(reference);
    const list = tables.map(name => 'managed.' + name).join(', ');
    await reference.query('LOCK TABLE ' + list + ' IN SHARE MODE NOWAIT');
    const expected = await fingerprints(reference, tables);
    db('pg_dump', '-U', 'sirr_dev', '-Fc', '-f', '/tmp/invited.dump', 'sirr_dev');
    db('createdb', '-U', 'sirr_dev', 'invited_restore');
    db('pg_restore', '-U', 'sirr_dev', '--single-transaction', '--exit-on-error',
      '-d', 'invited_restore', '/tmp/invited.dump');
    restored = connect('invited_restore');
    const target = await restored.connect();
    try {
      await target.query('BEGIN');
      await target.query("SET LOCAL TIME ZONE 'UTC'");
      assert.deepEqual(await inventory(target), tables);
      await target.query('LOCK TABLE ' + list + ' IN ACCESS EXCLUSIVE MODE NOWAIT');
      const verify = async () => {
        const actual = await fingerprints(target, tables);
        if (!expected.every((value, i) => value === actual[i])) throw Error('Restore mismatch');
      };
      await target.query('SAVEPOINT negative_control');
      assert.equal((await target.query('UPDATE managed.text_devices SET approved_peer=NULL')).rowCount, 2);
      await assert.rejects(verify, /Restore mismatch/);
      await target.query('ROLLBACK TO negative_control');
      await verify();
      assert.equal((await target.query('SELECT 1 FROM managed.passwords WHERE temporary_until IS NOT NULL')).rowCount, 0);
      assert.equal((await target.query('DELETE FROM managed.web_sessions WHERE account_id IS NOT NULL')).rowCount, 2);
      await target.query('DELETE FROM managed.web_sessions');
      await target.query('DELETE FROM managed.history_requests');
      await target.query('DELETE FROM managed.enrollment');
      await target.query('DELETE FROM managed.objects WHERE expires_at IS NOT NULL');
      assert.equal((await target.query('SELECT 1 FROM managed.challenges')).rowCount, 0);
      assert.equal((await target.query('COMMIT')).command, 'COMMIT');
    } finally { target.release(true); }
    const destination = new URL(url);
    destination.pathname = '/invited_restore';
    return { pool: restored, url: destination.href };
  } catch (error) {
    await restored?.end();
    throw error;
  } finally { reference.release(true); }
}
