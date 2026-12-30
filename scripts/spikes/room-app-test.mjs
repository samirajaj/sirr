import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { withLocalRoom } from './room-app.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
await withLocalRoom(async (origin, inbox) => {
  const browser = await require('playwright').chromium.launch({
    channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', args: ['--renderer-process-limit=3'],
  });
  const errors = [], sent = [], pages = [];
  try {
    for (const [locale, width] of [['ar', 390], ['en', 1080], ['ar', 320]]) {
      const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width, height: 800 },
        colorScheme: width === 320 ? 'dark' : 'light' });
      page.setDefaultTimeout(7500);
      page.on('pageerror', e => errors.push(e.name));
      page.on('websocket', socket => {
        assert.equal(socket.url(), origin.replace('https:', 'wss:') + '/api/v1/rooms/live');
        socket.on('framesent', ({ payload }) => { if (Buffer.isBuffer(payload)) sent.push(payload); });
      });
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      const response = await page.goto(origin + '/' + locale);
      assert.equal(response.headers()['cache-control'], 'no-store');
      assert.equal(response.headers()['x-robots-tag'], 'noindex, nofollow');
      await page.locator('nav').waitFor();
      pages.push(page);
    }
    const [host, ...guests] = pages;
    const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
    const fits = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const page of pages) await fits(page);
    await host.locator('[name=mailbox]').fill('guest@example.invalid');
    await press(host, 'إرسال رمز التحقّق');
    await host.locator('[name=code]').waitFor();
    const messages = await (await fetch(inbox + '/api/v1/messages')).json();
    const mail = await (await fetch(inbox + '/api/v1/message/' + messages.messages[0].ID)).json();
    const code = /^Code (\d{8})$/.exec(mail.Text.trim())?.[1];
    assert.ok(code);
    await host.locator('[name=code]').fill(code);
    const result = host.waitForResponse(origin + '/api/v1/rooms');
    await press(host, 'إنشاء الغرفة');
    const { owner, invitation, id } = await (await result).json();
    assert.equal(await host.locator('textarea').inputValue(), id + '.' + invitation);
    assert.ok(!(await host.content()).includes(owner));
    for (const [i, guest] of guests.entries()) {
      await guest.locator('nav button').last().click();
      await guest.locator('[name=invite]').fill(id + '.' + invitation);
      await guest.locator('[name=alias]').fill(i ? 'ليلى' : 'Omar');
      await guest.locator('form button').click();
      await guest.locator('.status').waitFor();
    }
    await host.locator('.request').nth(1).waitFor();
    await press(host, 'تثبيت الحضور ومقارنة الرمز');
    const codes = await Promise.all(pages.map(page => page.locator('output').innerText()));
    assert.ok(codes[0] && new Set(codes).size === 1);
    for (const page of pages) {
      await fits(page);
      assert.equal(await page.locator('[name=message]').count(), 0);
      await page.locator('.panel button').click();
    }
    for (const [i, page] of pages.entries()) {
      const value = ['هل يناسبكم اللقاء غدًا؟', 'Yes, 10 works for me.', 'تمام، أراكم غدًا.'][i];
      await page.locator('[name=message]').fill(value);
      await page.locator('.composer button').click();
      for (const target of pages) {
        await target.getByText(value, { exact: true }).waitFor();
        assert.equal(await target.locator('article i,article b').count(), 0);
        await fits(target);
      }
      assert.equal(sent.length, i + 1);
      assert.ok(sent.every(frame => !frame.includes(value)));
    }
    if (process.env.SIRR_CAPTURE_LOCAL === '1') {
      await host.screenshot({ path: '.local/room-ar.png' });
      await guests[0].screenshot({ path: '.local/room-en.png' });
    }
    const literal = 'اختبار <i>' + randomUUID() + '</i>';
    await host.locator('[name=message]').fill(literal);
    await host.locator('.composer button').click();
    await guests[0].getByText(literal, { exact: true }).waitFor();
    assert.equal(await guests[0].locator('article i').count(), 0);
    assert.ok(sent.every(frame => !frame.includes(literal)));
    await press(guests[0], 'Leave');
    await host.locator('[name=message]').waitFor({ state: 'detached' });
    await press(host, 'استقبال طلبات جديدة');
    await host.locator('textarea').waitFor();
    await guests[0].reload();
    await guests[0].locator('nav button').last().click();
    await guests[0].locator('[name=invite]').fill(id + '.' + invitation);
    await guests[0].locator('form button').click();
    await host.locator('.request').waitFor();
    await press(host, 'تثبيت الحضور ومقارنة الرمز');
    for (const page of [host, guests[0]]) {
      assert.notEqual(await page.locator('output').innerText(), codes[0]);
      await page.locator('.panel button').click();
      assert.equal(await page.locator('article').count(), 0);
    }
    await host.locator('[name=message]').waitFor();
    await press(host, 'إنهاء الغرفة');
    await host.getByText('انتهت الغرفة.').waitFor();
    for (const page of pages) {
      await page.locator('[name=message]').waitFor({ state: 'detached' });
      assert.equal(await page.locator('article,textarea').count(), 0);
      assert.ok(await page.evaluate(async () => !localStorage.length && !sessionStorage.length &&
        !(await indexedDB.databases()).length && !(await caches.keys()).length));
    }
    assert.deepEqual(errors, []);
    console.log('PASS local OTP, three browser contexts, matching codes, private frames, end and cleanup', browser.version());
  } finally { await browser.close(); }
});
