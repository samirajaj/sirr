import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { generateRegistrationOptions, verifyRegistrationResponse, type RegistrationResponseJSON } from '@simplewebauthn/server';
import { audit, authenticate, requireAccess, verifier } from './credentials.js';
import { authenticator, codeCounter, createRecoveryCodes, protect, recoveryDigest, unwrap, wrap } from './authenticator.js';
import { type Pending, save } from './challenges.js';
import { hash, issue } from './sessions.js';

async function begin(client: PoolClient, data: Record<string, unknown>): Promise<Pending['context']> {
  if (data.op === 'recover') {
    const actor = await authenticate(client, 'admin', data.password);
    requireAccess(actor.admin && !actor.temporary);
    const used = await client.query('DELETE FROM managed.recovery_codes WHERE account_id=$1 AND digest=$2',
      [actor.id, recoveryDigest(data.recovery)]);
    requireAccess(used.rowCount === 1);
    return { admin: actor.id, generation: actor.generation };
  }
  requireAccess(typeof data.code === 'string' && /^[a-f0-9]{64}$/.test(data.code));
  const { rows: [record] } = await client.query('UPDATE managed.enrollment SET claimed=true ' +
    'WHERE digest=$1 AND NOT claimed AND expires_at>clock_timestamp() RETURNING id', [hash(data.code)]);
  requireAccess(record);
  return { enrollment: record.id };
}

export async function enroll(client: PoolClient, token: string, origin: string, data: Record<string, unknown>) {
  const context = await begin(client, data);
  const id = hash(token);
  if (data.method === 'totp') {
    if (context.enrollment) {
      const record = await verifier(data.password);
      context.password = { nonce: record.nonce.toString('hex'), digest: record.digest.toString('hex') };
    }
    const challenge = randomBytes(32).toString('base64url');
    const otp = authenticator();
    const seed = otp.secret.base32;
    context.otp = wrap(token, challenge, seed);
    context.factor = await protect(data.password, seed);
    await save(client, id, 'register', context, challenge);
    return { body: { otp: { challenge, uri: otp.toString(), seed } } };
  }
  requireAccess(data.method === 'passkey' || data.method === undefined);
  const register = await generateRegistrationOptions({
    rpID: new URL(origin).hostname, rpName: 'sirr', userName: 'admin', attestationType: 'none',
    authenticatorSelection: { userVerification: 'required' },
  });
  await save(client, id, 'register', context, register.challenge);
  return { body: { register } };
}

async function activate(client: PoolClient, pending: Pending, password: unknown): Promise<string> {
  const { context, expires_at } = pending;
  await client.query('SELECT pg_advisory_xact_lock(527401, 2)');
  if (context.enrollment) {
    const record = context.password ? {
      nonce: Buffer.from(context.password.nonce, 'hex'), digest: Buffer.from(context.password.digest, 'hex'),
    } : await verifier(password);
    const claimed = await client.query('DELETE FROM managed.enrollment WHERE id=$1 AND claimed ' +
      'AND least(expires_at,$2)>clock_timestamp() AND NOT EXISTS (SELECT 1 FROM managed.accounts WHERE is_admin)',
      [context.enrollment, expires_at]);
    requireAccess(claimed.rowCount === 1);
    const { rows: [admin] } = await client.query(
      "INSERT INTO managed.accounts(login,is_admin,enabled) VALUES ('admin',true,true) RETURNING id");
    await client.query('INSERT INTO managed.passwords(account_id,nonce,digest) VALUES ($1,$2,$3)',
      [admin.id, record.nonce, record.digest]);
    await audit(client, admin.id, admin.id, 'bootstrap');
    return admin.id;
  }
  // Recover only after verifying the replacement. An interrupted attempt
  // burns one rescue code but leaves the enrolled factor and sessions intact.
  const { admin, generation } = context;
  requireAccess(admin && generation);
  const updated = await client.query('UPDATE managed.accounts SET generation=generation+1 WHERE id=$1 ' +
    'AND generation=$2 AND is_admin AND enabled AND $3::timestamptz>clock_timestamp()', [admin, generation, expires_at]);
  requireAccess(updated.rowCount === 1);
  await client.query('DELETE FROM managed.web_sessions WHERE account_id=$1', [admin]);
  await client.query('DELETE FROM managed.passkeys WHERE account_id=$1', [admin]);
  await client.query('DELETE FROM managed.authenticators WHERE account_id=$1', [admin]);
  await client.query('DELETE FROM managed.recovery_codes WHERE account_id=$1', [admin]);
  await audit(client, admin, admin, 'recover');
  return admin;
}

export async function register(client: PoolClient, pending: Pending, origin: string, token: string, data: Record<string, unknown>) {
  requireAccess(pending.action === 'register' && pending.expires_at.getTime() > Date.now());
  const { otp, factor } = pending.context;
  let admin: string;
  if (otp && factor) {
    requireAccess(data.op === 'otp');
    const counter = codeCounter(unwrap(token, pending.challenge, otp), data.otp);
    admin = await activate(client, pending, undefined);
    await client.query('INSERT INTO managed.authenticators(account_id,salt,encrypted_seed,last_counter) VALUES ($1,$2,$3,$4)',
      [admin, Buffer.from(factor.salt, 'hex'), factor.encrypted, counter]);
  } else {
    requireAccess(!otp && data.op === 'register');
    const result = await verifyRegistrationResponse({
      response: data.response as RegistrationResponseJSON, expectedRPID: new URL(origin).hostname,
      expectedOrigin: origin, requireUserVerification: true, expectedChallenge: pending.challenge,
    });
    requireAccess(result.verified && result.registrationInfo.userVerified);
    const key = result.registrationInfo.credential;
    admin = await activate(client, pending, data.password);
    await client.query('INSERT INTO managed.passkeys(account_id,credential_id,public_key,sign_count) VALUES ($1,$2,$3,$4)',
      [admin, key.id, Buffer.from(key.publicKey), key.counter]);
  }
  const recoveryCodes = await createRecoveryCodes(client, admin);
  const session = await issue(client, hash(token));
  return { ...session, body: { ...session.body, recoveryCodes } };
}
