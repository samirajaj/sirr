import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { withConversations } from './conversations.mjs';

const WebSocket = createRequire(resolve('apps/server/package.json'))('ws');
const require = createRequire(resolve('.local/sirr-m0/package.json'));
const event = (socket, type) => once(socket, type, { signal: AbortSignal.timeout(5000) });

await withConversations(async ({ pool, admin, member, other, request, origin, notify }) => {
  const room = member.room;
  const headers = { 'Content-Type': 'application/octet-stream', 'Idempotency-Key': randomUUID() };
  const uploaded = await request(member, 'conversations/' + room + '/uploads',
    { method: 'POST', headers: { ...headers, 'X-Sirr-Bytes': '1' }, body: Buffer.alloc(1) });
  const object = { id: (await uploaded.json()).attachmentId };
  const committed = await request(member, 'conversations/' + room + '/messages',
    { method: 'POST', headers: { ...headers, 'X-Sirr-Upload': object.id }, body: Buffer.alloc(1) });
  assert.equal(committed.status, 201);
  const messages = id => 'conversations/' + id + '/messages';
  const file = (id, key) => 'conversations/' + id + '/attachments/' + key;
  for (const actor of [admin, member]) {
    for (const path of [messages(room), file(room, object.id)]) {
      const response = await request(actor, path);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  }
  for (const path of [messages(room), messages(randomUUID()), file(room, object.id),
    file(other.room, object.id), file(other.room, randomUUID())]) {
    const response = await request(other, path);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { code: 'NOT_FOUND' });
  }
  assert.equal((await request(null, messages(room))).status, 401);
  assert.equal((await request(member, messages(room), { headers: { Origin: 'https://foreign.invalid' } })).status, 403);
  assert.equal((await request({ ...member, csrf: other.csrf }, 'socket-ticket', { method: 'POST' })).status, 403);
  async function subscribe(actor, id, permitted) {
    const response = await request(actor, 'socket-ticket', { method: 'POST' });
    assert.equal(response.status, 201);
    const { ticket } = await response.json();
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/api/v1/events', 'sirr.v1',
      { origin, headers: { Cookie: actor.cookie } });
    await event(socket, 'open');
    socket.send(ticket);
    assert.equal(String((await event(socket, 'message'))[0]), 'ready');
    socket.send(id);
    if (permitted) assert.equal(String((await event(socket, 'message'))[0]), 'subscribed');
    else assert.equal((await event(socket, 'close'))[0], 1008);
    return socket;
  }
  await subscribe(other, room, false);
  const socket = await subscribe(member, room, true);
  const changed = event(socket, 'message');
  await notify(room);
  assert.equal(String((await changed)[0]), 'changed');
  const closed = event(socket, 'close');
  await pool.query('UPDATE managed.accounts SET generation=generation+1 WHERE id=$1', [member.id]);
  await notify(room);
  assert.equal((await closed)[0], 1008);
  assert.equal((await request(member, file(room, object.id))).status, 404);
  assert.equal((await request(member, messages(room))).status, 404);
  await subscribe(member, room, false);
  console.log('PASS conversation and file access, foreign socket, generation reset and delivery checks');

  const bundle = await require('esbuild').build({
    stdin: { loader: 'tsx', resolveDir: resolve('apps/web'), contents: [
      "import {createRoot} from 'react-dom/client';",
      "import {ManagedConversation} from './components/managed-conversation';",
      "const root = createRoot(document.querySelector('main'));",
      "window.mount = lang => root.render(<ManagedConversation locale={lang} scope={lang}><output>ready</output></ManagedConversation>);",
    ].join('\n') }, write: false, jsx: 'automatic', bundle: true,
  });
  const browser = await require('playwright').chromium.launch({ channel: 'chrome', args: ['--renderer-process-limit=1'] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.setContent('<main></main>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    for (const [lang, text] of [['ar', /المسؤول.*المشفّرة.*موثوق/], ['en', /administrator.*Encrypted.*trusted device/]]) {
      await page.evaluate(value => window.mount(value), lang);
      await page.getByText(text).waitFor();
      assert.equal(await page.locator('output').count(), 0);
      await page.getByRole('button').click();
      await page.locator('output').waitFor();
    }
    console.log('PASS disclosure before use and scope switch in both locales');
  } finally { await browser.close(); }
});
