import assert from 'node:assert/strict';

export async function testRooms(host, origin, browser, pool) {
  console.log('Verify direct room invitations, late admission, fan-out and termination');
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const comparison = page => page.locator('main [data-comparison]').textContent();
  const count = (page, n) => page.locator('main [data-count="' + n + '"]').waitFor();
  const visible = (page, text) => page.getByText(text, { exact: true }).waitFor();
  const send = async (page, text) => {
    await page.locator('main form textarea').fill(text);
    await page.locator('main form textarea').press('Enter');
  };
  const errors = [];
  const guests = [];
  await click(host, 'إنشاء غرفة مؤقتة');
  await host.locator('main select').selectOption('5');
  await click(host, 'ابدأ الغرفة');
  await count(host, 1);
  async function add(total) {
    await click(host, 'دعوة ضيف');
    const invitation = await host.locator('main textarea[readonly]').inputValue();
    const url = new URL(invitation);
    assert.equal(url.origin, origin);
    assert.ok(url.hash.startsWith('#join=') && !url.search);
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 320, height: 800 } });
    guests.push(page);
    page.setDefaultTimeout(15000);
    page.on('pageerror', e => errors.push(e.name));
    await page.route('**/*', route => {
      const request = route.request();
      const parsed = new URL(request.url());
      if (parsed.origin !== origin || parsed.pathname.startsWith('/api/') || parsed.hash || request.method() !== 'GET') {
        errors.push('Unexpected request');
        return route.abort();
      }
      return route.continue();
    });
    const target = origin + '/en/rooms' + url.hash;
    await page.goto(target);
    await page.locator('main button:not([disabled])').first().waitFor();
    await click(page, 'Join room');
    assert.ok(page.url() === origin + '/en/rooms');
    const answer = await page.locator('main textarea[readonly]').inputValue();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const input = host.locator('main textarea:not([readonly])');
    await input.fill('bad response');
    await click(host, 'توصيل الضيف');
    await host.locator('main [role=alert]').waitFor();
    await input.fill(answer);
    await click(host, 'توصيل الضيف');
    const expected = await comparison(host);
    assert.ok(expected.length === 39 && expected === await comparison(page));
    await click(host, 'الرمزان متطابقان');
    await visible(host, 'بانتظار موافقة الطرف الآخر…');
    assert.equal(await page.locator('main form').count(), 0);
    await click(page, 'The codes match');
    for (const p of [host, ...guests]) await count(p, total);
    return page;
  }
  const first = await add(2);
  await send(host, 'before-join');
  await visible(first, 'before-join');
  const second = await add(3);
  await send(second, '<i>synthetic guest</i>');
  for (const page of [host, first, second]) await visible(page, '<i>synthetic guest</i>');
  assert.equal(await second.getByText('before-join').count(), 0);
  await send(first, 'غرفة تجريبية');
  await visible(second, 'غرفة تجريبية');
  assert.equal((await pool.query('SELECT 1 FROM managed.messages')).rowCount, 0);
  await click(host, 'إنهاء الغرفة');
  await click(host, 'إنهاء الغرفة');
  await visible(host, 'أُغلقت الغرفة');
  for (const page of guests) {
    await visible(page, 'Room closed');
    assert.equal(await page.locator('main article, main textarea').count(), 0);
    assert.ok(await page.evaluate(async () => !(await indexedDB.databases()).length &&
      !localStorage.length && !sessionStorage.length && !(await caches.keys()).length));
    await page.context().close();
  }
  assert.deepEqual(errors, []);
  await click(host, 'الحسابات');
  await host.getByRole('heading', { name: 'إدارة الحسابات', exact: true }).waitFor();
  console.log('PASS three direct clients, no guest API requests, no replay, guest stores empty');
}
