import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import type { PoolClient } from 'pg';
import { derive, InvalidOtp, requireAccess } from './credentials.js';

export function authenticator(secret = new Secret({ size: 20 })) {
  return new TOTP({ issuer: 'sirr', label: 'admin', algorithm: 'SHA1', digits: 6, period: 30, secret });
}

export function codeCounter(seed: string, value: unknown, timestamp = Date.now()): number {
  requireAccess(typeof value === 'string' && /^[0-9]{6}$/.test(value));
  const otp = authenticator(Secret.fromBase32(seed));
  const delta = otp.validate({ token: value, timestamp, window: 1 });
  if (delta === null) throw new InvalidOtp();
  return otp.counter({ timestamp }) + delta;
}

function seal(key: Buffer, purpose: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

function open(key: Buffer, purpose: string, envelope: string) {
  const bytes = Buffer.from(envelope, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}

// Only the browser has the random 256-bit HttpOnly bearer. Never key the
// envelope with the stored session id, CSRF proof, or a database password.
function sessionKey(token: string) {
  return createHash('sha256').update('sirr/second-factor/v1/' + token).digest();
}

export function wrap(token: string, binding: string, seed: string) {
  return seal(sessionKey(token), binding, seed);
}

export function unwrap(token: string, binding: string, envelope: string) {
  return open(sessionKey(token), binding, envelope);
}

// This salt is independent of the password verifier. A database export
// alone cannot provide the key used to decrypt the enrolled secret.
export async function protect(password: unknown, seed: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  try {
    return { salt: salt.toString('hex'), encrypted: seal(key, 'sirr/admin/totp/v1', seed) };
  } finally { key.fill(0); }
}

export async function unlock(password: unknown, salt: Buffer, encrypted: string) {
  const key = await derive(password, salt);
  try { return open(key, 'sirr/admin/totp/v1', encrypted); }
  finally { key.fill(0); }
}

export function recoveryDigest(code: unknown) {
  requireAccess(typeof code === 'string');
  const normalized = code.toLowerCase().replace(/[-\s]/g, '');
  requireAccess(/^[a-f0-9]{24}$/.test(normalized));
  return createHash('sha256').update('sirr/recovery/v1/' + normalized).digest();
}

export async function createRecoveryCodes(client: PoolClient, account: string) {
  const codes = Array.from({ length: 8 }, () => randomBytes(12).toString('hex').match(/.{6}/g)!.join('-'));
  await client.query('INSERT INTO managed.recovery_codes(account_id,digest) SELECT $1, unnest($2::bytea[])',
    [account, codes.map(recoveryDigest)]);
  return codes;
}
