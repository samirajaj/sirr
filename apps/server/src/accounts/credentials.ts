import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';

export class Denied extends Error {}
export class Throttled extends Denied {}
export class InvalidOtp extends Denied {}
export function requireAccess(condition: unknown): asserts condition {
  if (!condition) throw new Denied();
}

export function username(value: unknown): string {
  requireAccess(typeof value === 'string' && /^[a-z0-9._-]{3,48}$/i.test(value));
  return value.toLowerCase();
}

let active = 0;
export async function derive(password: unknown, nonce: Buffer): Promise<Buffer> {
  requireAccess(typeof password === 'string' && password && Buffer.byteLength(password) <= 256);
  if (active >= 2) throw new Throttled();
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) => argon2('argon2id', {
      message: password, nonce, parallelism: 1, tagLength: 32, memory: 19 * 1024, passes: 2,
    }, (error, output) => error ? reject(error) : resolve(output)));
  } finally { active--; }
}

export async function verifier(password: unknown) {
  requireAccess(typeof password === 'string' && [...password].length >= 15);
  const nonce = randomBytes(16);
  return { nonce, digest: await derive(password, nonce) };
}

export interface Actor {
  id: string;
  generation: string;
  login: string;
  admin: boolean;
  temporary: boolean;
}

export async function authenticate(client: PoolClient, name: string, password: unknown): Promise<Actor> {
  const { rows: [row] } = await client.query(
    'SELECT a.id, a.generation, a.login, a.enabled, a.is_admin AS admin, p.nonce, p.digest, ' +
    'p.temporary_until IS NOT NULL AS temporary FROM managed.accounts a ' +
    'JOIN managed.passwords p ON a.id=p.account_id WHERE a.login=$1 FOR SHARE OF a', [name]);
  const check = await derive(password, row?.nonce ?? randomBytes(16));
  requireAccess(timingSafeEqual(check, row?.digest ?? Buffer.alloc(32)) && row?.enabled);
  if (row.temporary) {
    const claim = await client.query("UPDATE managed.passwords SET claimed=true, " +
      "temporary_until=least(temporary_until,clock_timestamp()+interval '5 minutes') " +
      'WHERE account_id=$1 AND NOT claimed AND temporary_until>clock_timestamp() AND digest=$2', [row.id, row.digest]);
    requireAccess(claim.rowCount === 1 && !row.admin);
  }
  return { id: row.id, generation: row.generation, login: row.login, admin: row.admin, temporary: row.temporary };
}

export async function replaceTemporary(client: PoolClient, actor: Actor, password: unknown) {
  requireAccess(actor.temporary && !actor.admin);
  const { rows: [old] } = await client.query(
    'SELECT nonce,digest FROM managed.passwords WHERE account_id=$1 AND claimed FOR UPDATE', [actor.id]);
  requireAccess(old && !timingSafeEqual(await derive(password, old.nonce), old.digest));
  const next = await verifier(password);
  const update = await client.query('UPDATE managed.passwords SET nonce=$2,digest=$3,temporary_until=NULL,claimed=false ' +
    'WHERE account_id=$1 AND temporary_until>clock_timestamp()', [actor.id, next.nonce, next.digest]);
  requireAccess(update.rowCount === 1);
  await client.query('UPDATE managed.accounts SET generation=generation+1 WHERE id=$1', [actor.id]);
  await client.query('DELETE FROM managed.web_sessions WHERE account_id=$1', [actor.id]);
  await audit(client, actor.id, actor.id, 'change');
}

export async function audit(client: PoolClient, actor: string, target: string, action: string) {
  await client.query('INSERT INTO managed.account_events(actor,target,action) VALUES ($1,$2,$3)', [actor, target, action]);
}
