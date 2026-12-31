import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { generateAuthenticationOptions, verifyAuthenticationResponse, type AuthenticationResponseJSON } from '@simplewebauthn/server';
import { type Actor, InvalidOtp, requireAccess } from './credentials.js';
import { type Action, type Pending, save } from './challenges.js';
import { codeCounter, unlock, unwrap, wrap } from './authenticator.js';
import { hash } from './sessions.js';

function verification(pending: Pending, origin: string) {
  requireAccess(pending.expires_at.getTime() > Date.now());
  return { expectedRPID: new URL(origin).hostname, expectedOrigin: origin,
    requireUserVerification: true, expectedChallenge: pending.challenge };
}

export async function prompt(client: PoolClient, token: string, origin: string, admin: Actor,
  action: Action, target?: string, password?: unknown) {
  requireAccess(admin.admin && !admin.temporary);
  const id = hash(token);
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
  const { rows: [factor] } = await client.query(
    'SELECT salt,encrypted_seed FROM managed.authenticators WHERE account_id=$1', [admin.id]);
  if (factor) {
    const challenge = randomBytes(32).toString('base64url');
    if (action === 'login') {
      const seed = await unlock(password, factor.salt, factor.encrypted_seed);
      context.otp = wrap(token, challenge, seed);
    } else {
      const { rows: [session] } = await client.query(
        'SELECT encrypted_factor FROM managed.web_sessions WHERE id=$1 AND account_id=$2', [id, admin.id]);
      requireAccess(session?.encrypted_factor);
      context.otp = wrap(token, challenge, unwrap(token, 'session:' + admin.id, session.encrypted_factor));
    }
    await save(client, id, action, context, challenge);
    return { body: { otp: { challenge } } };
  }
  const { rows } = await client.query('SELECT credential_id AS id FROM managed.passkeys WHERE account_id=$1', [admin.id]);
  requireAccess(rows.length);
  const authenticate = await generateAuthenticationOptions({
    rpID: new URL(origin).hostname, allowCredentials: rows.map(row => ({ id: row.id })), userVerification: 'required',
  });
  await save(client, id, action, context, authenticate.challenge);
  return { body: { authenticate } };
}

export async function confirm(client: PoolClient, pending: Pending, origin: string,
  token: string, data: Record<string, unknown>, actor: Actor | null): Promise<{ admin: Actor; seed?: string }> {
  const { admin, generation } = pending.context;
  requireAccess(pending.action !== 'register' && admin && generation);
  requireAccess(pending.action === 'login' ? !actor : actor?.admin && actor.id === admin && !actor.temporary);
  const { rows: [account] } = await client.query(
    'SELECT login FROM managed.accounts WHERE id=$1 AND generation=$2 AND is_admin AND enabled FOR SHARE', [admin, generation]);
  requireAccess(account);
  const verified = { id: admin, generation, login: account.login, admin: true, temporary: false };
  if (pending.context.otp) {
    requireAccess(data.op === 'otp');
    const seed = unwrap(token, pending.challenge, pending.context.otp);
    const counter = codeCounter(seed, data.otp);
    // Compare and advance in one statement, even for simultaneous browser sessions.
    const accepted = await client.query('UPDATE managed.authenticators SET last_counter=$2 WHERE account_id=$1 ' +
      'AND last_counter<$2 AND $3::timestamptz>clock_timestamp()', [admin, counter, pending.expires_at]);
    if (accepted.rowCount !== 1) throw new InvalidOtp();
    return { admin: verified, seed };
  }
  requireAccess(data.op === 'assert');
  const response = data.response as AuthenticationResponseJSON;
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
  return { admin: verified };
}
