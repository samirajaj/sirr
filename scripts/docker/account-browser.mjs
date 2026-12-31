import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cp, lstat, mkdtemp, realpath, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { createServer as socket } from 'node:net';
import { dirname, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createApplication } from '../../apps/server/dist/app.js';
import { migrate } from '../../apps/server/migrate.mjs';
import { loopbackTls } from '../spikes/loopback-tls.mjs';
import { withTestDatabase } from './conversations.mjs';
import { testRooms } from './direct-rooms.mjs';
import { restoreInvited } from './invited-restore.mjs';

const { chromium } = createRequire(resolve('.local/sirr-m0/package.json'))('playwright');
const web = resolve(process.env.SIRR_TEST_WEB ?? 'apps/web');
const standalone = resolve(web, '.next/standalone/apps/web');
const channel = process.env.SIRR_TEST_BROWSER ?? 'chrome';
const host = '127.0.0.1';
const tls = loopbackTls();
await cp(resolve(web, '.next/static'), resolve(standalone, '.next/static'), { recursive: true });
await cp(resolve(web, 'public'), resolve(standalone, 'public'), { recursive: true });

await withTestDatabase(async ({ pool, url, compose, connect }) => {
  await migrate(pool);
  const placeholder = socket().listen(0, host);
  await once(placeholder, 'listening');
  const port = placeholder.address().port;
  await new Promise(resolve => placeholder.close(resolve));
  delete process.env.VERCEL;
  process.env.DATABASE_URL = url;
  let server = await createApplication();
  await server.init();
  let api = server.getHttpAdapter().getInstance();
  const proxy = createServer(tls, (req, res) => {
    if (req.url.startsWith('/api/v1/')) return api(req, res);
    const upstream = request({ host, port, path: req.url, method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(upstream);
  }).listen(0, host);
  await once(proxy, 'listening');
  const origin = 'https://localhost:' + proxy.address().port;
  process.env.SIRR_ACCOUNTS_ORIGIN = origin;
  const child = spawn(process.execPath, [resolve(standalone, 'server.js')], {
    windowsHide: true, cwd: standalone, stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: '', NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      PORT: String(port), HOSTNAME: host },
  });
  let browser, profile, persistent, restored;
  const restore = process.env.SIRR_TEST_RESTORE === '1';
  const timeout = setTimeout(() => { void browser?.close(); void persistent?.close(); }, 300_000);
  try {
    for (let i=0; i<80; i++) {
      const result = await fetch('http://' + host + ':' + port + '/en/accounts').catch(() => undefined);
      if (result) {
        assert.equal(result.status, 200);
        assert.equal(result.headers.get('x-frame-options'), 'DENY');
        assert.ok((await result.text()).includes('noindex'));
        break;
      }
      if (i===79) throw Error('Web startup deadline');
      await delay(250);
    }
    const launch = { channel, args: ['--renderer-process-limit=2', '--disable-background-networking',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] };
    browser = await chromium.launch(launch);
    if (restore) {
      assert.equal(await realpath('.local'), resolve('.local'));
      profile = await mkdtemp(resolve('.local', 'invited-browser-'));
    }
    const errors = [];
    async function tab(lang, width, member = false) {
      const options = { ignoreHTTPSErrors: true, viewport: { width, height: 900 } };
      if (member && profile) persistent = await chromium.launchPersistentContext(profile, { ...launch, ...options });
      const page = member && persistent ? await persistent.newPage() : await browser.newPage(options);
      page.setDefaultTimeout(12_000);
      page.on('pageerror', e => errors.push(e.name));
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      await page.goto(origin + '/' + lang);
      await page.locator('.account-link').click();
      await page.locator('[name=name]').waitFor();
      await page.getByText(lang === 'ar' ? 'المسؤول هو الطرف الآخر في المحادثة الفردية' :
        'The administrator is the other person in your one-to-one chat').waitFor();
      await page.getByText(lang === 'ar' ? 'إلى أن يحذفها المشغّل' : 'until the operator removes them').waitFor();
      assert.equal(await page.locator('html').getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('.language-switch').getAttribute('href'), lang === 'ar' ? '/en/accounts' : '/ar/accounts');
      if (process.env.SIRR_TEST_SCREEN === '1') await page.screenshot({ path: '.local/test106-' + lang + '.png' });
      return page;
    }
    const a = await tab('ar', 1180);
    let u = await tab('en', 320, true);
    const cdp = await a.context().newCDPSession(a);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    } });
    const fill = (page, key, value) => page.locator('[name=' + key + ']').fill(value);
    const submit = page => page.locator('form button[type=submit]').click();
    const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
    const heading = (page, name) => page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
    const secret = () => randomBytes(21).toString('base64url');
    const master = secret(), normal = secret();
    const login = async (page, name, password) => {
      await fill(page, 'name', name);
      await fill(page, 'password', password);
      await submit(page);
    };
    console.log('Verify registration and password plus passkey sign-in');
    assert.equal(await a.getByText('إعداد المسؤول', { exact: true }).count(), 0);
    await a.goto(origin + '/ar/accounts#setup');
    await heading(a, 'إعداد المسؤول');
    await a.locator('[name=method][value=passkey]').check();
    const code = (await pool.query('SELECT managed.begin_enrollment() AS code')).rows[0].code;
    await fill(a, 'code', code);
    await fill(a, 'password', master);
    await fill(a, 'confirm', master);
    await submit(a);
    await a.getByText('تم إعداد حساب', { exact: false }).waitFor();
    const recovery = await a.locator('ol code').first().textContent();
    assert.equal(await a.locator('ol code').count(), 8);
    await click(a, 'حفظت الرموز، متابعة');
    await login(a, 'admin', master);
    await heading(a, 'إدارة الحسابات');
    await a.reload();
    await heading(a, 'إدارة الحسابات');
    await testRooms(a, origin, browser, pool);
    console.log('Verify provisioning and password replacement');
    await fill(a, 'name', 'tester');
    await submit(a);
    const temporary = async () => {
      const value = await a.locator('main input[readonly]').inputValue();
      assert.ok(value.length === 32);
      await click(a, 'إخفاء');
      return value;
    };
    const first = await temporary();
    await login(u, 'tester', first);
    await heading(u, 'Change password');
    await fill(u, 'password', normal);
    await fill(u, 'confirm', normal);
    await submit(u);
    await heading(u, 'Sign in');
    await login(u, 'tester', normal);
    await heading(u, 'My account');
    await u.reload();
    await heading(u, 'My account');
    console.log('Verify device pairing, retry after a lost acknowledgment and encrypted history');
    await click(a, 'فتح المحادثة');
    await click(u, 'Open conversation');
    const fingerprint = page => page.locator('main [data-comparison]').textContent();
    const comparison = await fingerprint(a);
    assert.ok(comparison.length === 39 && comparison === await fingerprint(u));
    assert.ok(await u.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click(a, 'الرمزان متطابقان');
    await a.getByText('بانتظار تأكيد الطرف الآخر').waitFor();
    assert.equal(await a.locator('textarea').count(), 0);
    await click(u, 'The codes match');
    let dropped = false;
    await u.route('**/api/v1/accounts', async route => {
      if (dropped || route.request().postDataJSON().action !== 'send') return route.fallback();
      const saved = await route.fetch();
      assert.equal(saved.status(), 200);
      dropped = true;
      await route.abort();
    });
    const message = '<b>synthetic</b>';
    await u.locator('textarea').fill(message);
    await click(u, 'Send');
    await click(u, 'Retry sending');
    await a.getByText(message, { exact: true }).waitFor();
    await a.locator('textarea').fill('مرحبًا بكم');
    await a.locator('textarea').press('Enter');
    await u.getByText('مرحبًا بكم', { exact: true }).waitFor();
    assert.equal(await u.locator('main article').count(), 2);
    assert.ok(await u.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const messages = await pool.query('SELECT ciphertext FROM managed.messages');
    assert.equal(messages.rowCount, 2);
    assert.ok(messages.rows.every(({ ciphertext }) => !ciphertext.includes(message) && !ciphertext.includes('مرحبًا بكم')));
    await a.reload();
    await click(a, 'فتح المحادثة');
    await a.getByText(message, { exact: true }).waitFor();
    await a.getByText('مرحبًا بكم', { exact: true }).waitFor();
    console.log('Verify simulated voice, cancellation, retry, verified playback, reload and corruption');
    let voiceDropped = false;
    await a.route('**/api/v1/accounts', async route => {
      if (voiceDropped || JSON.parse(route.request().postData()).action !== 'voice-send') return route.fallback();
      const saved = await route.fetch();
      assert.equal(saved.status(), 200);
      voiceDropped = true;
      await route.abort();
    });
    const record = async () => {
      await click(a, 'تسجيل رسالة صوتية');
      await a.getByText('جارٍ التسجيل', { exact: true }).waitFor();
      await delay(1600);
      await click(a, 'إيقاف');
      await a.locator('main section audio').waitFor();
    };
    await record();
    await click(a, 'إلغاء');
    assert.equal((await pool.query('SELECT 1 FROM managed.objects')).rowCount, 0);
    await record();
    const voiceSend = () => a.locator('main section[aria-label="تسجيل رسالة صوتية"]').getByRole('button',
      { name: 'إرسال', exact: true }).click();
    await voiceSend();
    await a.getByText('تعذّر إرسال التسجيل.', { exact: false }).waitFor();
    await voiceSend();
    await a.getByRole('button', { name: 'تسجيل رسالة صوتية', exact: true }).waitFor();
    assert.ok(voiceDropped);
    const play = async page => {
      await click(page, 'Load voice message');
      const player = page.locator('main article audio');
      await player.waitFor();
      await player.evaluate(element => element.play());
      await page.waitForFunction(() => document.querySelector('main article audio')?.currentTime > .1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    await play(u);
    await u.reload();
    await click(u, 'Open conversation');
    await play(u);
    if (restore) {
      console.log('Verify fresh browser process and PostgreSQL restore with the original profile');
      await persistent.close();
      await a.goto('about:blank');
      await server.close();
      const target = await restoreInvited({ pool, compose, connect, url });
      pool = restored = target.pool;
      process.env.DATABASE_URL = target.url;
      server = await createApplication();
      await server.init();
      api = server.getHttpAdapter().getInstance();
      await a.goto(origin + '/ar/accounts');
      await a.locator('[name=name]').waitFor();
      await login(a, 'admin', master);
      await click(a, 'فتح المحادثة');
      await a.getByText(message, { exact: true }).waitFor();
      u = await tab('en', 320, true);
      await login(u, 'tester', normal);
      await click(u, 'Open conversation');
      await u.getByText(message, { exact: true }).waitFor();
      await u.getByText('مرحبًا بكم', { exact: true }).waitFor();
      await play(u);
      console.log('PASS restored text and verified recording after fresh sign-in');
    }
    if (process.env.SIRR_TEST_SCREEN === 'voice') {
      await u.screenshot({ path: resolve(web, 'voice-test-320.png') });
      await a.screenshot({ path: resolve(web, 'voice-test-1180.png') });
    }
    const objects = await pool.query('SELECT ciphertext FROM managed.objects WHERE expires_at IS NULL');
    assert.equal(objects.rowCount, 1);
    assert.ok(objects.rows[0].ciphertext.length > 128);
    assert.equal((await pool.query('SELECT 1 FROM managed.messages')).rowCount, 3);
    await pool.query('UPDATE managed.objects SET ciphertext=set_byte(ciphertext,10,get_byte(ciphertext,10) # 1)');
    await click(a, 'تحميل الرسالة الصوتية');
    await a.getByText('تعذّر التحقّق من التسجيل.', { exact: false }).waitFor();
    assert.equal(await a.locator('main article audio').count(), 0);
    await click(u, 'Record voice message');
    await u.getByText('Recording', { exact: true }).waitFor();
    await delay(1600);
    await click(u, 'Stop');
    await u.locator('main audio[aria-label="Preview recording"]').waitFor();
    await u.locator('main section[aria-label="Record voice message"]').getByRole('button',
      { name: 'Send', exact: true }).click();
    await a.getByRole('button', { name: 'تحميل الرسالة الصوتية', exact: true }).nth(1).click();
    await a.locator('main article audio').evaluate(element => element.play());
    await a.waitForFunction(() => document.querySelector('main article audio')?.currentTime > .1);
    assert.equal((await pool.query('SELECT 1 FROM managed.objects WHERE expires_at IS NULL')).rowCount, 2);
    await click(a, 'الحسابات');
    await heading(a, 'إدارة الحسابات');
    const approve = async name => {
      await click(a, name);
      await click(a, 'تأكيد الهوية');
    };
    console.log('Verify disable, session revocation, reactivation and reset');
    await approve('تعطيل');
    await a.getByText('معطّل', { exact: true }).waitFor();
    await u.locator('main [role=alert]').waitFor();
    assert.equal(await u.locator('main article').count(), 0);
    assert.equal(await u.locator('main audio').count(), 0);
    assert.equal((await pool.query('SELECT 1 FROM managed.device_history')).rowCount, 0);
    await u.reload();
    await heading(u, 'Sign in');
    await approve('إعادة التفعيل');
    const second = await temporary();
    await login(u, 'tester', normal);
    await u.locator('[role=alert]').waitFor();
    await approve('إعادة تعيين كلمة المرور');
    const third = await temporary();
    assert.ok(second !== third && first !== third);
    await login(u, 'tester', second);
    await u.locator('[role=alert]').waitFor();
    await login(u, 'tester', third);
    await heading(u, 'Change password');
    await click(u, 'Sign out');
    await u.getByText('Signed out.', { exact: true }).waitFor();
    await click(a, 'تسجيل الخروج');
    await a.getByText('تم تسجيل الخروج.', { exact: true }).waitFor();
    console.log('Verify passkey recovery into an authenticator app');
    await click(u, 'Lost your verification method?');
    await fill(u, 'recovery', recovery);
    await fill(u, 'password', master);
    await submit(u);
    await heading(u, 'Link your authenticator');
    await u.locator('main details summary').click();
    const seed = await u.locator('main details code').textContent();
    assert.ok(await u.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await u.locator('main svg').count(), 1);
    const { TOTP } = createRequire(resolve('apps/server/package.json'))('otpauth');
    const app = new TOTP({ secret: seed });
    if (Date.now() % 30_000 > 24_000) await delay(30_100 - Date.now() % 30_000);
    await fill(u, 'otp', app.generate({ timestamp: Date.now() - 30_000 }));
    await submit(u);
    await heading(u, 'Save your recovery codes');
    await click(u, 'I saved the codes. Continue');
    await login(u, 'admin', master);
    await heading(u, 'Two-step verification');
    await fill(u, 'otp', app.generate());
    await submit(u);
    await heading(u, 'Manage accounts');
    await click(u, 'Sign out');
    await u.getByText('Signed out.', { exact: true }).waitFor();
    assert.equal((await pool.query('SELECT 1 FROM managed.web_sessions WHERE account_id IS NOT NULL')).rowCount, 0);
    assert.equal((await pool.query('SELECT 1 FROM managed.accounts WHERE conversation_id IS NOT NULL')).rowCount, 1);
    assert.deepEqual(errors, []);
    console.log('PASS', channel, 'Arabic and English, 320/1180, passkey, member lifecycle and logout');
  } finally {
    clearTimeout(timeout);
    await persistent?.close();
    await browser?.close();
    child.kill();
    proxy.closeAllConnections();
    proxy.close();
    await server.close();
    await restored?.end();
    if (profile) {
      assert.equal(dirname(await realpath(profile)), resolve('.local'));
      assert.equal((await lstat(profile)).isSymbolicLink(), false);
      await rm(profile, { recursive: true, maxRetries: 3 });
    }
  }
}, false);
