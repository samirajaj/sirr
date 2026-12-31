import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse,
  verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Pool, PoolClient } from 'pg';
import { type Actor, audit, requireAccess, verifier } from './credentials.js';
import { hash, inspect, transaction } from './sessions.js';

export type Management = 'provision' | 'enable' | 'disable' | 'reset';
type Action = 'login' | Management;
interface Pending {
  action: 'register' | Action;
  context: { enrollment?: string; admin?: string; generation?: string; target?: string; revision?: string };
  challenge: string;
  expires_at: Date;
}

async function save(client: PoolClient, id: Buffer, action: Pending['action'], context: Pending['context'], challenge: string) {
  await client.query('INSERT INTO managed.challenges(session_id,action,context,challenge) VALUES ($1,$2,$3,$4) ' +
    'ON CONFLICT (session_id) DO UPDATE SET action=EXCLUDED.action, context=EXCLUDED.context, ' +
    'challenge=EXCLUDED.challenge, expires_at=EXCLUDED.expires_at', [id, action, context, challenge]);
}

// Consume the challenge in its own transaction so even failed assertions cannot be retried.
export async function consume(pool: Pool, id: Buffer, csrf: string): Promise<Pending> {
  return transaction(pool, async client => {
    await inspect(client, id, csrf);
    const { rows: [pending] } = await client.query<Pending>('DELETE FROM managed.challenges ' +
      'WHERE session_id=$1 AND expires_at>clock_timestamp() RETURNING action,context,challenge,expires_at', [id]);
    requireAccess(pending);
    return pending;
  });
}

export async function enroll(client: PoolClient, id: Buffer, origin: string, code: unknown) {
  requireAccess(typeof code === 'string' && /^[a-f0-9]{64}$/.test(code));
  const { rows: [record] } = await client.query('UPDATE managed.enrollment SET claimed=true ' +
    'WHERE digest=$1 AND NOT claimed AND expires_at>clock_timestamp() RETURNING id', [hash(code)]);
  requireAccess(record);
  const register = await generateRegistrationOptions({
    rpID: new URL(origin).hostname, rpName: 'sirr', userName: 'admin', attestationType: 'none',
    authenticatorSelection: { userVerification: 'required' },
  });
  await save(client, id, 'register', { enrollment: record.id }, register.challenge);
  return { body: { register } };
}

function verification(pending: Pending, origin: string) {
  requireAccess(pending.expires_at.getTime() > Date.now());
  return { expectedRPID: new URL(origin).hostname, expectedOrigin: origin,
    requireUserVerification: true, expectedChallenge: pending.challenge };
}

export async function register(client: PoolClient, pending: Pending, origin: string, response: unknown, password: unknown) {
  requireAccess(pending.action === 'register' && pending.context.enrollment);
  const result = await verifyRegistrationResponse({
    ...verification(pending, origin), response: response as RegistrationResponseJSON,
  });
  requireAccess(result.verified && result.registrationInfo.userVerified);
  const key = result.registrationInfo.credential;
  const passwordRecord = await verifier(password);
  await client.query('SELECT pg_advisory_xact_lock(527401, 2)');
  const claimed = await client.query('DELETE FROM managed.enrollment WHERE id=$1 AND claimed ' +
    'AND least(expires_at,$2)>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM managed.accounts WHERE is_admin)',
    [pending.context.enrollment, pending.expires_at]);
  requireAccess(claimed.rowCount === 1);
  const { rows: [admin] } = await client.query(
    "INSERT INTO managed.accounts(login,is_admin,enabled) VALUES ('admin',true,true) RETURNING id");
  await client.query('INSERT INTO managed.passwords(account_id,nonce,digest) VALUES ($1,$2,$3)',
    [admin.id, passwordRecord.nonce, passwordRecord.digest]);
  await client.query('INSERT INTO managed.passkeys(account_id,credential_id,public_key,sign_count) VALUES ($1,$2,$3,$4)',
    [admin.id, key.id, Buffer.from(key.publicKey), key.counter]);
  await audit(client, admin.id, admin.id, 'bootstrap');
}

export async function prompt(client: PoolClient, id: Buffer, origin: string, admin: Actor,
  action: Action, target?: string) {
  requireAccess(admin.admin && !admin.temporary);
  const { rows } = await client.query('SELECT credential_id AS id FROM managed.passkeys WHERE account_id=$1', [admin.id]);
  requireAccess(rows.length);
  const context: Pending['context'] = { admin: admin.id, generation: admin.generation };
  if (action !== 'login') {
    requireAccess(target && target !== admin.login);
    context.target = target;
    const { rows: [member] } = await client.query('SELECT generation,enabled FROM managed.accounts ' +
      'WHERE login=$1 AND administrator_id=$2', [target, admin.id]);
    if (action === 'provision') requireAccess(!member);
    else {
      requireAccess(member && (action === 'enable' ? !member.enabled : member.enabled));
      context.revision = member.generation;
    }
  }
  const authenticate = await generateAuthenticationOptions({
    rpID: new URL(origin).hostname, allowCredentials: rows.map(row => ({ id: row.id })), userVerification: 'required',
  });
  await save(client, id, action, context, authenticate.challenge);
  return { body: { authenticate } };
}

export async function confirm(client: PoolClient, pending: Pending, origin: string,
  assertion: unknown, actor: Actor | null): Promise<Actor> {
  const { admin, generation } = pending.context;
  requireAccess(pending.action !== 'register' && admin && generation);
  requireAccess(pending.action === 'login' ? !actor : actor?.admin && actor.id === admin && !actor.temporary);
  const response = assertion as AuthenticationResponseJSON;
  requireAccess(typeof response?.id === 'string');
  const { rows: [key] } = await client.query('SELECT p.public_key,p.sign_count,a.login FROM managed.passkeys p ' +
    'JOIN managed.accounts a ON a.id=p.account_id WHERE a.id=$1 AND a.generation=$2 AND a.is_admin AND a.enabled ' +
    'AND p.credential_id=$3 FOR UPDATE OF p', [admin, generation, response.id]);
  requireAccess(key);
  const result = await verifyAuthenticationResponse({
    ...verification(pending, origin), response,
    credential: { id: response.id, publicKey: new Uint8Array(key.public_key), counter: Number(key.sign_count) },
  });
  requireAccess(result.verified && result.authenticationInfo.userVerified);
  const updated = await client.query('UPDATE managed.passkeys SET sign_count=$2 WHERE credential_id=$1 ' +
    'AND sign_count=$3 AND $4::timestamptz>clock_timestamp()',
    [response.id, result.authenticationInfo.newCounter, key.sign_count, pending.expires_at]);
  requireAccess(updated.rowCount === 1);
  return { id: admin, generation, login: key.login, admin: true, temporary: false };
}
