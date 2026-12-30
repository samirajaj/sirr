import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { withLocalAccounts } from './server.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
await withLocalAccounts(async ({ origin, setup, pool }) => {
  const browser = await require('playwright').chromium.launch({
    channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', args: ['--renderer-process-limit=3'],
  });
  const errors = [];
  const timeout = setTimeout(() => { void browser.close(); }, 90_000);
  try {
    async function tab(lang, width) {
      const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width, height: 800 } });
      page.setDefaultTimeout(7500);
      page.on('pageerror', e => errors.push(e.name));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      // Run permission checks with the test client's own current request
      // token. No cookie, credential or token leaves the browser.
      await page.addInitScript(() => {
        let token = '';
        const request = window.fetch.bind(window);
        window.fetch = async (...args) => {
          const response = await request(...args);
          if (args[0] === '/account' && response.ok) {
            const result = await response.clone().json();
            if (result.csrf) token = result.csrf;
          }
          return response;
        };
        window.checkPermission = async (op, omit) => (await request('/account', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sirr-CSRF': omit ? '' : token },
          body: JSON.stringify({ op, target: 'trial' }),
        })).status;
      });
      await page.goto(origin + '/' + lang);
      await page.locator('nav').waitFor();
      const direct = (op, omit = false) => page.evaluate(args => window.checkPermission(...args), [op, omit]);
      return { page, direct };
    }
    const admin = await tab('ar', 1080), user = await tab('en', 320);
    const a = admin.page, u = user.page;
    const cdp = await a.context().newCDPSession(a);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    } });
    const pass = () => randomBytes(24).toString('base64url');
    const master = pass(), normal = pass();
    const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
    const submit = page => page.locator('form button[type=submit]').click();
    const input = (page, name, value) => page.locator('[name=' + name + ']').fill(value);
    const login = async (page, name, key) => {
      await input(page, 'user', name);
      await input(page, 'password', key);
      await submit(page);
    };
    const creds = async () => {
      const value = await a.locator('.credential input').inputValue();
      assert.ok(value.length >= 24);
      await press(a, 'إخفاء كلمة المرور');
      assert.equal(await a.locator('.credential input').count(), 0);
      return value;
    };
    await a.locator('nav button').last().click();
    await input(a, 'code', setup);
    await input(a, 'password', master);
    await input(a, 'confirm', master);
    await submit(a);
    await a.locator('[name=user]').waitFor();
    assert.equal(await admin.direct('list'), 403);
    await login(a, 'admin', master);
    await a.locator('.directory').waitFor();
    assert.equal(await admin.direct('list', true), 403);
    assert.equal(await admin.direct('assert'), 403);
    await input(a, 'target', 'Guest');
    await submit(a);
    const temp = await creds();
    await a.locator('.person').waitFor();
    await login(u, 'guest', temp);
    await u.locator('[name=confirm]').waitFor();
    for (const action of ['list', 'provision', 'disable']) assert.equal(await user.direct(action), 403);
    await input(u, 'password', normal);
    await input(u, 'confirm', normal);
    await submit(u);
    await u.locator('[name=user]').waitFor();
    await login(u, 'guest', temp);
    await u.locator('[role=alert]').waitFor();
    await login(u, 'guest', normal);
    await u.getByRole('heading', { name: 'Your conversation with the administrator' }).waitFor();
    for (const action of ['provision', 'disable', 'enable', 'reset']) assert.equal(await user.direct(action), 403);
    assert.equal(await user.direct('list'), 200);
    for (const page of [a, u]) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        !document.cookie.length && !localStorage.length && !sessionStorage.length));
    }
    const manage = async action => {
      await press(a, action);
      await press(a, 'تأكيد');
      await a.locator('.person button').first().waitFor();
      await a.waitForFunction(() => !document.querySelector('.person button')?.disabled);
    };
    await manage('تعطيل');
    await a.getByText('معطّل', { exact: true }).waitFor();
    assert.equal(await user.direct('list'), 403);
    await manage('تفعيل');
    await a.getByText('نشط', { exact: true }).waitFor();
    assert.equal(await user.direct('list'), 403);
    await press(u, 'Sign out');
    await login(u, 'guest', normal);
    await u.getByText('guest', { exact: true }).waitFor();
    await manage('إعادة تعيين كلمة المرور');
    const replacement = await creds();
    assert.ok(temp !== replacement);
    assert.equal(await user.direct('list'), 403);
    await press(u, 'Sign out');
    await login(u, 'guest', replacement);
    await u.locator('[name=confirm]').waitFor();
    await press(u, 'Sign out');
    await login(u, 'guest', replacement);
    await u.locator('[role=alert]').waitFor();
    const result = await pool.query('SELECT count(*)::int AS accounts, count(conversation_id)::int AS rooms FROM managed.accounts');
    assert.deepEqual(result.rows[0], { accounts: 2, rooms: 1 });
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM managed.devices')).rows[0].n, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM managed.trial_events')).rows[0].n, 6);
    await press(a, 'تسجيل الخروج');
    await a.locator('[name=user]').waitFor();
    assert.equal(await admin.direct('list'), 403);
    assert.deepEqual(errors, []);
    console.log('PASS WebAuthn, provisioning, mandatory replacement, role checks and revocation', browser.version());
  } finally { clearTimeout(timeout); await browser.close(); }
});
