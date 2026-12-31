import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { createApplication } from '../../apps/server/dist/app.js';
import { migrate, plan } from '../../apps/server/migrate.mjs';
import { withTestDatabase } from './conversations.mjs';

const { URI } = createRequire(new URL('../../apps/server/package.json', import.meta.url))('otpauth');

export async function verifyFactors({ pool, url }) {
  // Start with an enrollment already issued by the previous deployment.
  const steps = await plan();
  await migrate(pool, steps.slice(0, 5));
  const activation = (await pool.query('SELECT managed.begin_enrollment() AS code')).rows[0].code;
  await migrate(pool);
  assert.equal(await migrate(pool), 0);
  process.env.DATABASE_URL = url;
  delete process.env.VERCEL;
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const origin = base.replace('http:', 'https:');
    process.env.SIRR_ACCOUNTS_ORIGIN = origin;
    const endpoint = base + '/api/v1/accounts';
    const guest = async () => {
      let cookie = '', csrf = '';
      async function post(data, expected = 200) {
        const response = await fetch(endpoint, { method: 'POST', headers: {
          origin, 'content-type': 'application/json', cookie, 'x-sirr-csrf': csrf,
        }, body: JSON.stringify(data) });
        assert.equal(response.status, expected, data.op + ' HTTP ' + response.status + ', expected ' + expected);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const body = await response.json();
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        if (body.csrf) csrf = body.csrf;
        return body;
      }
      await post({ op: 'start' });
      return post;
    };
    const first = await guest(), second = await guest();
    const password = randomBytes(28).toString('hex');
    const setup = { op: 'setup', code: activation, method: 'totp', password };
    const begin = await first(setup);
    const otp = URI.parse(begin.otp.uri);
    const seed = begin.otp.seed;
    assert.ok(otp.secret.base32 === seed && otp.digits === 6 && otp.period === 30);
    assert.ok(!JSON.stringify((await pool.query('SELECT * FROM managed.challenges')).rows).includes(seed));
    const check = (reply, value) => ({ op: 'otp', challenge: reply.otp.challenge, otp: value });
    const wrong = token => {
      const current = new Set([-1, 0, 1, 2].map(n => token.generate({ timestamp: Date.now() + n * 30_000 })));
      return ['000001', '000002', '000003', '000004', '000005'].find(v => !current.has(v));
    };
    await second(setup, 403);
    await second(check(begin, otp.generate()), 403);
    await first({ op: 'register', response: {} }, 403);
    await first(check(begin, wrong(otp)), 422);
    assert.equal((await pool.query('SELECT 1 FROM managed.accounts')).rowCount, 0);
    // Keep three distinct windows available for enrollment, login and approval.
    if (Date.now() % 30_000 > 23_000) {
      await new Promise(resolve => setTimeout(resolve, 30_100 - Date.now() % 30_000));
    }
    const now = Date.now();
    const previous = otp.generate({ timestamp: now - 30_000 });
    const created = await first(check(begin, previous));
    assert.equal(created.state, 'guest');
    assert.equal(new Set(created.recoveryCodes).size, 8);
    const stored = JSON.stringify((await pool.query(
      'SELECT encrypted_seed,digest FROM managed.authenticators JOIN managed.recovery_codes USING(account_id)')).rows);
    assert.ok(!stored.includes(seed) && !stored.includes(password) && !stored.includes(created.recoveryCodes[0]));
    await first(check(begin, previous), 403);
    const login = { op: 'login', name: 'admin', password };
    const challenge = await first(login);
    assert.deepEqual(Object.keys(challenge.otp), ['challenge']);
    await first({ op: 'list' }, 403);
    await first(check(challenge, previous), 422);
    const other = await second(login);
    const current = otp.generate({ timestamp: now });
    const signed = await first(check(challenge, current));
    assert.equal(signed.state, 'admin');
    await second(check(other, current), 422);
    await first(check(challenge, current), 403);
    const action = await first({ op: 'provision', target: 'tester' });
    await first(check(action, current), 422);
    const done = await first({ ...check(action, otp.generate({ timestamp: now + 30_000 })), target: 'ignored' });
    assert.ok(done.temporary && done.accounts[0].login === 'tester');
    assert.equal(done.accounts.length, 1);

    const restore = { op: 'recover', method: 'totp', recovery: created.recoveryCodes[0], password };
    await second({ ...restore, password: password + 'x' }, 403);
    const replacement = await second(restore);
    await second(restore, 403);
    await second(check(replacement, wrong(URI.parse(replacement.otp.uri))), 422);
    await first({ op: 'list' });
    const fresh = URI.parse(replacement.otp.uri);
    const restored = await second(check(replacement, fresh.generate()));
    assert.ok(restored.recoveryCodes.length === 8 && !restored.recoveryCodes.includes(created.recoveryCodes[0]));
    await first({ op: 'list' }, 403);
    await second({ ...restore, recovery: created.recoveryCodes[1] }, 403);
    const fail = await second(login);
    await pool.query('DELETE FROM managed.throttles');
    for (let i=0; i<5; i++) await second(check(fail, wrong(fresh)), 422);
    await second(check(fail, fresh.generate()), 403);
    const expired = await second(login);
    await pool.query("UPDATE managed.challenges SET expires_at=now()-interval '1 second'");
    await second(check(expired, fresh.generate()), 403);
    const retry = await second(login);
    const success = await second(check(retry, fresh.generate({ timestamp: Date.now() + 30_000 })));
    assert.equal(success.state, 'admin');
    await second({ op: 'logout' });
    console.log('PASS upgrade, TOTP enrollment, retries, proof binding, replay, management, recovery, revocation and expiry');
  } finally { await app.close(); }
}

if (import.meta.main) await withTestDatabase(verifyFactors, false);
