import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { TemporaryRooms } from '../../apps/server/dist/temporary/rooms.js';
import { listenForRooms } from '../../apps/server/dist/temporary/sockets.js';
import { loopbackTls } from './loopback-tls.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const bundle = await require('esbuild').build({
  stdin: { resolveDir: resolve('.'), contents: `
    import * as device from './scripts/spikes/device.mjs';
    import { temporarySession } from './apps/web/components/temporary-session.ts';
    window.device = device;
    window.connectGuest = async ({ invitation, ticket }) => {
      const log = document.querySelector('main');
      window.session = temporarySession(invitation, ticket, device, value => {
        const item = document.createElement('p');
        item.textContent = value;
        log.append(item);
      }, () => {
        log.replaceChildren();
        window.ended = true;
      });
      return await window.session.ready;
    };
  ` },
  write: false, bundle: true, nodePaths: [resolve('.local/sirr-m0/node_modules')],
  external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
    '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
});
let code;
let now = Date.now();
const rooms = new TemporaryRooms(async (_, otp) => { code = otp; }, () => now);
const gateway = await listenForRooms(rooms, loopbackTls());
const browser = await require('playwright').chromium.launch({
  channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', args: ['--renderer-process-limit=3'],
});
try {
  const pages = [];
  const outgoing = [];
  for (let index = 0; index < 3; index++) {
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    page.setDefaultTimeout(6000);
    await page.route('**/*', route => new URL(route.request().url()).origin === gateway.origin
      ? route.continue() : route.abort());
    page.on('websocket', socket => {
      assert.equal(socket.url(), gateway.origin.replace('https:', 'wss:') + '/api/v1/rooms/live');
      socket.on('framesent', ({ payload }) => { if (Buffer.isBuffer(payload)) outgoing.push(payload); });
    });
    // Establish a real loopback document context before attaching the fixture.
    const initial = await page.goto(gateway.origin);
    assert.equal(initial.headers()['cache-control'], 'no-store');
    await page.setContent('<main></main>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    pages.push(page);
  }
  const empty = async page => {
    assert.equal(await page.locator('main p').count(), 0);
    assert.ok(await page.evaluate(async () => !localStorage.length && !sessionStorage.length &&
      !(await indexedDB.databases()).length && !(await caches.keys()).length &&
      !(await navigator.serviceWorker.getRegistrations()).length));
  };
  for (const expiry of [false, true]) {
    const challenge = await rooms.challenge('local', 'room@example.invalid');
    const created = rooms.create('local', rooms.verify(challenge, code), 5);
    const { id: room, invitation, owner } = created;
    const roster = await Promise.all(pages.map(async p => {
      await p.evaluate(() => { window.ended = false; });
      return p.evaluate(id => window.device.init(id), randomUUID());
    }));
    const welcome = await pages[0].evaluate(data => window.device.create(data), { room, roster });
    for (const p of pages.slice(1)) await p.evaluate(data => window.device.join(data), { room, roster, welcome });
    const allowed = new Set(roster.map(entry => entry.key));
    let spent;
    for (const [i, page] of pages.entries()) {
      const ticket = gateway.issueAdmission(room, () => allowed.has(roster[i].key));
      spent = ticket;
      assert.ok(await page.evaluate(proofs => window.connectGuest(proofs), { invitation: room + '.' + invitation, ticket }));
    }
    const rejected = ticket => pages[0].evaluate(({ room, invitation, ticket }) => new Promise(resolve => {
      const socket = new WebSocket('wss://' + location.host + '/api/v1/rooms/live', 'sirr.v1');
      socket.onopen = () => socket.send(room + '.' + invitation + '.' + ticket);
      socket.onmessage = () => { socket.close(); resolve(false); };
      socket.onclose = () => resolve(true);
    }), { room, invitation, ticket });
    assert.ok(await rejected(spent));
    assert.ok(await rejected(invitation));
    assert.throws(() => rooms.terminate(room, invitation), /DENIED/);
    for (const [i, sender] of pages.entries()) {
      const text = 'تجربة <b>' + randomUUID() + '</b>';
      assert.ok(await sender.evaluate(value => window.session.send(value), text));
      for (const receiver of pages.filter((_, j) => j !== i)) {
        await receiver.getByText(text, { exact: true }).waitFor();
        assert.equal(await receiver.locator('main b').count(), 0);
      }
      assert.ok(outgoing.length && outgoing.every(frame => !frame.includes(text)));
    }
    if (expiry) {
      now += 300_000;
      assert.throws(() => gateway.issueAdmission(room, () => true), /ENDED/);
    } else {
      allowed.delete(roster[2].key);
      await pages[2].waitForFunction(() => window.ended);
      rooms.terminate(room, owner);
    }
    for (const p of pages) {
      await p.waitForFunction(() => window.ended);
      assert.equal(await p.evaluate(() => window.session.send('after')), false);
      await empty(p);
    }
  }
  console.log('PASS three isolated WSS peers, six MLS frames, ticket replay, revocation, expiry and client cleanup', browser.version());
} finally {
  await browser.close();
  await gateway.close();
}
