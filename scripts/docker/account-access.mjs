import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { withTestDatabase } from './conversations.mjs';
import { createApplication } from '../../apps/server/dist/app.js';
import { verifier } from '../../apps/server/dist/accounts/credentials.js';
import { migrate } from '../../apps/server/migrate.mjs';

await withTestDatabase(async ({ pool, url }) => {
  await migrate(pool);
  process.env.DATABASE_URL = url;
  delete process.env.VERCEL;
  delete process.env.SIRR_ACCOUNTS_ORIGIN;
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const origin = base.replace('http:', 'https:');
    const endpoint = base + '/api/v1/accounts';
    async function post(data, session = {}, expected = 200, overrides = {}) {
      const result = await fetch(endpoint, { method: 'POST', headers: {
        origin, 'content-type': 'application/json', cookie: session.cookie ?? '',
        'x-sirr-csrf': session.csrf ?? '', ...overrides,
      }, body: JSON.stringify(data) });
      assert.equal(result.status, expected);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      const body = await result.json();
      if (expected !== 200) {
        if (expected === 403) assert.deepEqual(body, { error: 'denied' });
        return;
      }
      const header = result.headers.get('set-cookie');
      if (header) {
        assert.ok(/^__Host-sirr-account=[A-Za-z0-9_-]*; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/.test(header));
        session.cookie = header.split(';')[0];
      }
      if (body.csrf) session.csrf = body.csrf;
      return body;
    }
    const start = { op: 'start' };
    const first = {}, other = {};
    await post(start, first, 404);
    process.env.SIRR_ACCOUNTS_ORIGIN = origin;
    await post(start, first, 403, { origin: 'https://other.invalid' });
    await post(start, first, 403, { 'sec-fetch-site': 'cross-site' });
    await post(start, first, 403, { 'content-type': 'text/plain' });
    await post(start, first);
    await post(start, other);
    const clock = { op: 'trial-clock', minutes: 5 };
    await post(clock, first, 403);
    const logout = { op: 'logout' };
    await post(logout, { cookie: first.cookie }, 403);
    await post(logout, { cookie: first.cookie, csrf: other.csrf }, 403);
    await post(logout, { ...first, cookie: first.cookie + '; ' + first.cookie }, 403);
    const code = async () => (await pool.query('SELECT managed.begin_enrollment() AS value')).rows[0].value;
    const stale = await code(), current = await code();
    await post({ op: 'setup', code: stale }, first, 403);
    const setup = { op: 'setup', code: current };
    const options = await post(setup, first);
    assert.equal(options.register.authenticatorSelection.userVerification, 'required');
    await post(setup, other, 403);
    await post({ op: 'register', response: {} }, first, 403);
    assert.equal((await pool.query('SELECT 1 FROM managed.challenges')).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM managed.accounts')).rowCount, 0);
    const admin = (await pool.query("INSERT INTO managed.accounts(login,is_admin,enabled) VALUES ('admin',true,true) RETURNING id")).rows[0].id;
    await assert.rejects(code(), /ADMIN_EXISTS/);
    const member = (await pool.query('INSERT INTO managed.accounts(login,is_admin,enabled,administrator_id,conversation_id) ' +
      "VALUES ('tester',false,true,$1,gen_random_uuid()) RETURNING id", [admin])).rows[0].id;
    const secret = () => randomBytes(24).toString('base64url');
    const initial = secret(), updated = secret();
    const record = await verifier(initial);
    await pool.query("INSERT INTO managed.passwords(account_id,nonce,digest,temporary_until) VALUES ($1,$2,$3,now()+interval '1 hour')",
      [member, record.nonce, record.digest]);
    const login = { op: 'login', name: 'tester', password: initial };
    const list = { op: 'list' };
    const guest = { ...first };
    const outcomes = await Promise.allSettled([post(login, first), post(login, other)]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled' && item.value.state === 'change').length, 1);
    const winner = outcomes[0].status === 'fulfilled' ? first : other;
    const loser = winner === first ? other : first;
    await post(login, loser, 403);
    await post(list, guest, 403);
    await post(list, winner, 403);
    await post(clock, winner, 403);
    await post({ op: 'change', password: initial }, winner, 403);
    await post({ op: 'change', password: updated }, winner);
    await post(login, winner, 403);
    const fresh = { ...login, password: updated };
    assert.equal((await post(fresh, winner)).state, 'member');
    for (const minutes of [4, 1441, 60.5, '60']) await post({ ...clock, minutes }, winner, 403);
    for (const minutes of [5, 1440]) {
      const start = Date.now();
      const { ends } = await post({ ...clock, minutes }, winner);
      assert.ok(ends >= start + minutes * 60000 && ends <= Date.now() + minutes * 60000);
    }
    await post({ op: 'provision', target: 'third' }, winner, 403);
    assert.deepEqual(await post(list, winner), { state: 'member', login: 'tester' });
    const copy = { ...winner };
    await post(logout, winner);
    await post(list, copy, 403);
    await post(fresh, loser);
    await pool.query("UPDATE managed.web_sessions SET idle_until=now()-interval '1 second' WHERE account_id=$1", [member]);
    await post(list, loser, 403);
    await post(start, loser);
    for (let i=0; i<10; i++) await post({ op: 'login', name: 'missing', password: secret() }, loser, 403);
    await post({ op: 'login', name: 'missing', password: secret() }, loser, 429);
    console.log('PASS origin, cookie, CSRF, enrollment, concurrent claim, replacement, authorization, expiry, logout and throttling');
  } finally { await app.close(); }
}, false);
