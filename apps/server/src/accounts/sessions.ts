import { createHash, randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AccountView } from '@sirr/contracts';
import { type Actor, requireAccess, Throttled } from './credentials.js';
import { wrap } from './authenticator.js';

export const hash = (value: string) => createHash('sha256').update(value).digest();
export const cookieName = '__Host-sirr-account';
const attributes = '; Path=/; HttpOnly; Secure; SameSite=Strict';
export const clearCookie = cookieName + '=' + attributes + '; Max-Age=0';
export type Reply = { cookie?: string; body: Record<string, unknown> };

export function readCookie(header: string | undefined) {
  const values = header?.split(';').map(pair => pair.trim()).filter(pair => pair.startsWith(cookieName + '='));
  if (!values?.length) return;
  const token = values[0]!.slice(cookieName.length + 1);
  requireAccess(values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(token));
  return token;
}

export async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='2500ms'");
    const result = await action(client);
    requireAccess((await client.query('COMMIT')).command === 'COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

// Counters commit independently of failed sign-ins, including across cold starts.
export async function limit(pool: Pool, bucket: string, maximum: number) {
  const { rows: [result] } = await pool.query(
    "INSERT INTO managed.throttles(bucket,hits,until_at) VALUES ($1,1,clock_timestamp()+interval '1 minute') " +
    "ON CONFLICT (bucket) DO UPDATE SET hits=CASE WHEN throttles.until_at<=clock_timestamp() THEN 1 ELSE throttles.hits+1 END, " +
    "until_at=CASE WHEN throttles.until_at<=clock_timestamp() THEN EXCLUDED.until_at ELSE throttles.until_at END RETURNING hits",
    [hash(bucket)]);
  if (result.hits > maximum) throw new Throttled();
}

export async function inspect(client: PoolClient, id: Buffer, csrf: string, chat = false, passive = false): Promise<Actor | null> {
  const live = ' WHERE id=$1 AND csrf=$2 AND least(idle_until,expires_at)>clock_timestamp() ';
  const fields = 'account_id, generation, temporary';
  const { rows: [session] } = await client.query(passive
    ? 'SELECT ' + fields + ' FROM managed.web_sessions' + live + 'FOR SHARE'
    : "UPDATE managed.web_sessions SET idle_until=clock_timestamp()+interval '15 minutes'" + live + 'RETURNING ' + fields,
    [id, hash(csrf)]);
  requireAccess(session);
  if (!session.account_id) return null;
  const { rows: [actor] } = await client.query('SELECT id, generation, login, is_admin AS admin FROM managed.accounts ' +
    'WHERE id=$1 AND generation=$2 AND enabled' + (chat ? '' : ' FOR SHARE'), [session.account_id, session.generation]);
  requireAccess(actor);
  return { ...actor, temporary: session.temporary };
}

export async function view(client: PoolClient, actor: Actor | null): Promise<AccountView> {
  if (!actor) return { state: 'guest' };
  if (actor.temporary) return { state: 'change', login: actor.login };
  if (!actor.admin) return { state: 'member', login: actor.login };
  const { rows } = await client.query('SELECT login, enabled FROM managed.accounts ' +
    'WHERE administrator_id=$1 AND NOT is_admin ORDER BY login', [actor.id]);
  return { state: 'admin', accounts: rows };
}

// The cookie stays HttpOnly. A separate proof can be recovered on refresh
// without writing a bearer token into local storage or invalidating other tabs.
const proof = (token: string) => hash('csrf:' + token).toString('base64url');

export async function issue(client: PoolClient, previous?: Buffer, actor?: Actor, seed?: string): Promise<Reply> {
  if (previous) await client.query('DELETE FROM managed.web_sessions WHERE id=$1', [previous]);
  const token = randomBytes(32).toString('base64url');
  const csrf = proof(token);
  const lifetime = !actor || actor.temporary ? 300 : 8 * 3600;
  const factor = seed && actor?.admin ? wrap(token, 'session:' + actor.id, seed) : null;
  await client.query('INSERT INTO managed.web_sessions(id,csrf,account_id,generation,temporary,idle_until,expires_at,encrypted_factor) ' +
    "VALUES ($1,$2,$3,$4,$5,clock_timestamp()+interval '15 minutes',clock_timestamp()+make_interval(secs=>$6),$7)",
    [hash(token), hash(csrf), actor?.id, actor?.generation, actor?.temporary ?? false, lifetime, factor]);
  return { cookie: cookieName + '=' + token + attributes + '; Max-Age=' + lifetime,
    body: { csrf, ...await view(client, actor ?? null) } };
}

export async function start(pool: Pool, token?: string): Promise<Reply> {
  await limit(pool, 'start', 120);
  return transaction(pool, async client => {
    await client.query('DELETE FROM managed.web_sessions WHERE id IN (SELECT id FROM managed.web_sessions ' +
      'WHERE least(idle_until,expires_at)<=now() LIMIT 100 FOR UPDATE SKIP LOCKED)');
    await client.query('DELETE FROM managed.throttles WHERE bucket IN (SELECT bucket FROM managed.throttles ' +
      'WHERE until_at<=now() LIMIT 100 FOR UPDATE SKIP LOCKED)');
    if (token) {
      const csrf = proof(token);
      const id = hash(token);
      const exists = await client.query('SELECT id FROM managed.web_sessions WHERE id=$1 AND least(idle_until,expires_at)>clock_timestamp() FOR UPDATE', [id]);
      if (exists.rowCount) {
        const actor = await inspect(client, id, csrf);
        if (actor) return { body: { csrf, ...await view(client, actor) } };
      }
      return issue(client, id);
    }
    return issue(client);
  });
}
