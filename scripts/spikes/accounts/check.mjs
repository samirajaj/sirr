import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { withLocalAccounts } from './server.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
await withLocalAccounts(async ({ origin, setup, pool }) => {
  const browser = await require('playwright').chromium.launch({
    channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', args: ['--use-fake-device-for-media-stream', '--renderer-process-limit=3'],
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
    const room = (await pool.query('SELECT conversation_id FROM managed.accounts WHERE NOT is_admin')).rows[0].conversation_id;
    const history = page => page.evaluate(async room => {
      const result = await fetch('/api/v1/conversations/' + room + '/messages', { cache: 'no-store' });
      return result.ok ? (await result.json()).messages.length : -result.status;
    }, room);
    const active = async () => (await pool.query('SELECT count(*)::int AS n FROM managed.devices WHERE authorized')).rows[0].n;
    let previous;
    async function pair(cancel = false) {
      assert.equal(await history(u), -401);
      assert.equal(await history(a), -401);
      await press(u, 'Open conversation');
      await press(u, 'Continue to conversation');
      await press(a, 'فتح المحادثة');
      await press(a, 'متابعة إلى المحادثة');
      const code = await a.locator('output').innerText();
      assert.equal(code, await u.locator('output').innerText());
      assert.match(code, /^[0-9A-F]{4}( [0-9A-F]{4}){7}$/);
      assert.notEqual(code, previous);
      previous = code;
      if (cancel) {
        await press(u, 'Close conversation');
        await u.getByRole('heading', { name: 'Your conversation with the administrator' }).waitFor();
        await a.locator('[name=user]').waitFor();
        assert.equal(await active(), 0);
        await login(a, 'admin', master);
        await a.locator('.directory').waitFor();
        return;
      }
      await press(a, 'قارنت الرمز وهو مطابق');
      await a.locator('output').waitFor({ state: 'detached' });
      assert.equal(await active(), 0);
      assert.equal(await history(a), -401);
      await press(u, 'I compared the code and it matches');
      for (const page of [a, u]) {
        await page.locator('.chat').waitFor();
        assert.equal(await history(page), 0);
        assert.equal(await page.locator('article').count(), 0);
      }
      assert.equal(await active(), 2);
    }
    const send = async (from, to, text) => {
      await input(from, 'text', text);
      await from.locator('.composer button').click();
      await to.getByText(text, { exact: true }).waitFor();
      await from.getByText(text, { exact: true }).waitFor();
      assert.equal(await to.locator('article img, article script').count(), 0);
    };
    await pair(true);
    await pair();
    const literal = '<img alt="trial"> synthetic';
    await send(u, a, literal);
    await send(a, u, 'وصل النص كما هو.');
    await u.context().grantPermissions(['microphone'], { origin });
    await press(u, 'Record voice message');
    await u.getByText('0:01', { exact: true }).waitFor();
    await press(u, 'Stop');
    await u.locator('audio').waitFor();
    await press(u, 'Send');
    await press(a, 'تحميل الرسالة الصوتية');
    const play = page => page.locator('article audio').evaluate(async element => {
      element.muted = true;
      await element.play();
      await new Promise(resolve => setTimeout(resolve, 200));
      element.pause();
      if (element.currentTime <= 0) throw Error('Playback stalled');
    });
    await play(a);
    await send(u, a, 'Can you hear the recording?');
    await send(a, u, 'نعم، الصوت واضح.');
    await a.context().grantPermissions(['microphone'], { origin });
    await press(a, 'تسجيل رسالة صوتية');
    await a.getByText('0:02', { exact: true }).waitFor();
    await press(a, 'إيقاف');
    await a.locator('section audio[aria-label="معاينة التسجيل"]').waitFor();
    await press(a, 'إرسال');
    await press(u, 'Load voice message');
    await play(u);
    await send(u, a, 'I can hear you too.');
    const { rows } = await pool.query('SELECT ciphertext,attachment_id FROM managed.messages');
    assert.equal(rows.length, 7);
    assert.equal(rows.filter(row => row.attachment_id).length, 2);
    assert.ok(rows.every(row => !row.ciphertext.includes(literal) && !row.ciphertext.includes('الصوت واضح')));
    for (const page of [a, u]) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        !document.cookie.length && !localStorage.length && !sessionStorage.length));
      if (process.env.SIRR_CAPTURE_TRIAL === '1') {
        await page.screenshot({ path: '.local/accounts-' + (page === a ? 'ar' : 'en') + '.png', fullPage: true });
      }
    }
    console.log('PASS matching device codes, future-only scope, literal text and bidirectional voice playback');
    const manage = async action => {
      await press(a, action);
      await press(a, 'تأكيد');
      await a.locator('.person button').first().waitFor();
      await a.waitForFunction(() => !document.querySelector('.person button')?.disabled);
    };
    await manage('تعطيل');
    await a.getByText('معطّل', { exact: true }).waitFor();
    await u.locator('[name=user]').waitFor();
    assert.equal(await u.locator('article, audio').count(), 0);
    assert.equal(await active(), 0);
    assert.equal(await history(u), -401);
    assert.equal(await history(a), -401);
    assert.equal(await user.direct('list'), 403);
    await manage('تفعيل');
    await a.getByText('نشط', { exact: true }).waitFor();
    assert.equal(await user.direct('list'), 403);
    await login(u, 'guest', normal);
    await u.getByText('guest', { exact: true }).waitFor();
    await pair();
    await send(a, u, 'جلسة جديدة');
    for (const page of [a, u]) {
      assert.equal(await history(page), 1);
      const oldFile = await page.evaluate(async path => (await fetch(path)).status,
        '/api/v1/conversations/' + room + '/attachments/' + rows.find(row => row.attachment_id).attachment_id + '/content');
      assert.equal(oldFile, 404);
    }
    await press(a, 'إغلاق المحادثة');
    await u.locator('[name=user]').waitFor();
    assert.equal(await active(), 0);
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
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM managed.device_history')).rows[0].n, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM managed.trial_events')).rows[0].n, 6);
    await press(a, 'تسجيل الخروج');
    await a.locator('[name=user]').waitFor();
    assert.equal(await admin.direct('list'), 403);
    assert.deepEqual(errors, []);
    console.log('PASS WebAuthn, provisioning, mandatory replacement, role checks and revocation', browser.version());
  } finally { clearTimeout(timeout); await browser.close(); }
});
