import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { Secret, URI } from 'otpauth';
import { authenticator, codeCounter, protect, recoveryDigest, unlock, unwrap, wrap } from '../src/accounts/authenticator.js';

test('provisioning is compatible with a standard authenticator app and six-digit RFC 6238 codes', () => {
  const otp = authenticator(Secret.fromUTF8('12345678901234567890'));
  const parsed = URI.parse(otp.toString());
  assert.equal(parsed.label, 'admin');
  assert.equal(parsed.issuer, 'sirr');
  assert.equal(parsed.algorithm, 'SHA1');
  assert.equal(parsed.digits, 6);
  assert.equal(otp.period, 30);
  const seed = otp.secret.base32;
  // RFC 6238 Appendix B, SHA-1 vectors truncated to six digits, including a leading zero.
  assert.equal(codeCounter(seed, '287082', 59_000), 1);
  assert.equal(codeCounter(seed, '081804', 1_111_111_109_000), 37_037_036);
  assert.equal(codeCounter(seed, '050471', 1_111_111_111_000), 37_037_037);
  assert.equal(codeCounter(seed, '287082', 60_000), 1);
  assert.throws(() => codeCounter(seed, '287082', 90_000));
  for (const invalid of [287082, undefined, '28708', '287082 ', '1234567', 'xxxxxx']) {
    assert.throws(() => codeCounter(seed, invalid, 59_000));
  }
});

test('the password and the current session independently protect enrolled and transient seeds', async () => {
  const seed = authenticator().secret.base32;
  const password = randomBytes(24).toString('hex');
  const stored = await protect(password, seed);
  assert.ok(!JSON.stringify(stored).includes(seed));
  const salt = Buffer.from(stored.salt, 'hex');
  assert.ok(await unlock(password, salt, stored.encrypted) === seed);
  await assert.rejects(unlock(password + 'x', salt, stored.encrypted));
  const token = randomBytes(32).toString('hex');
  const sealed = wrap(token, 'login', seed);
  assert.ok(unwrap(token, 'login', sealed) === seed);
  assert.throws(() => unwrap(token, 'management', sealed));
  assert.throws(() => unwrap(token + 'x', 'login', sealed));
  const tampered = Buffer.from(sealed, 'base64url');
  tampered[13] = tampered[13]! ^ 1;
  assert.throws(() => unwrap(token, 'login', tampered.toString('base64url')));
});

test('recovery recognizes grouped and ungrouped 96-bit codes only', () => {
  const code = randomBytes(12).toString('hex');
  assert.ok(recoveryDigest(code).equals(recoveryDigest(code.toUpperCase().match(/.{6}/g)!.join('-'))));
  assert.throws(() => recoveryDigest('123456'));
  assert.throws(() => recoveryDigest('X'.repeat(24)));
});
