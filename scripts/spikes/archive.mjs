// Isolated local archive experiment. No live credentials or production imports.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { withConversations } from '../docker/conversations.mjs';
import { ManagedSessions } from '../../apps/server/dist/managed/sessions.js';
import { listenManaged } from '../../apps/server/dist/managed/gateway.js';
import { testGroup } from './test-group.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));

// Runs entirely within the browser context. One non-extractable key per entry.
async function localEntry({ action, scope, wire, text }) {
  const id = JSON.stringify(scope);
  const encoder = new TextEncoder();
  const additionalData = encoder.encode(JSON.stringify([scope, wire]));
  const db = await new Promise((resolve, reject) => {
    const opening = indexedDB.open('synthetic-history', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('items');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => resolve(opening.result);
  });
  const transaction = (mode, run) => new Promise((resolve, reject) => {
    const tx = db.transaction('items', mode);
    const request = run(tx.objectStore('items'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
  try {
    if (action === 'save') {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encoder.encode(text));
      await transaction('readwrite', store => store.add({ key, iv, encrypted }, id));
      return true;
    }
    const item = await transaction('readonly', store => store.get(id));
    if (!item || item.key.extractable) return null;
    if (action === 'corrupt') new Uint8Array(item.encrypted)[0] ^= 1;
    try {
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: item.iv, additionalData }, item.key, item.encrypted);
      return new TextDecoder().decode(data);
    } catch { return null; }
  } finally { db.close(); }
}

await withConversations(async ({ member, admin, other, request, compose, connect }) => {
  const room = member.room;
  const path = 'conversations/' + room + '/messages';
  const payload = randomUUID();
  let group = await testGroup([member.verified.deviceId, admin.verified.deviceId], room);
  const frame = await group.send(0, Buffer.from(payload));
  const write = await request(member, path, {
    method: 'POST', body: frame, headers: { 'Content-Type': 'application/octet-stream', 'Idempotency-Key': randomUUID() },
  });
  assert.equal(write.status, 201);
  const [message] = (await (await request(admin, path)).json()).messages;
  const opened = await group.receive(1, Buffer.from(message.ciphertext, 'base64url'));
  assert.ok(opened.equals(Buffer.from(payload)));
  await assert.rejects(group.receive(1, frame));
  group = null;
  const scope = [admin.id, admin.verified.deviceId, room, message.sequence];
  const browser = await require('playwright').chromium.launch({
    channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', args: ['--renderer-process-limit=2'],
  });
  try {
    async function pageFor(context) {
      const page = await context.newPage();
      await page.route('**/*', route => route.fulfill({ body: '<main></main>', contentType: 'text/html' }));
      await page.goto('http://127.0.0.1');
      return page;
    }
    const trusted = await browser.newContext();
    const original = await pageFor(trusted);
    assert.ok(await original.evaluate(localEntry, {
      action: 'save', scope, wire: message.ciphertext, text: opened.toString(),
    }));
    opened.fill(0);
    await original.close();
    const db = (...args) => compose('exec', '-T', 'postgres', ...args);
    db('pg_dump', '-U', 'sirr_dev', '-Fc', '-f', '/tmp/archive.dump', 'sirr_dev');
    db('createdb', '-U', 'sirr_dev', 'recovered');
    db('pg_restore', '-U', 'sirr_dev', '-d', 'recovered', '--single-transaction', '/tmp/archive.dump');
    const recovery = connect('recovered');
    const sessions = new ManagedSessions();
    const listener = await listenManaged(recovery, sessions);
    try {
      await recovery.query('UPDATE managed.accounts SET generation=generation+1');
      const get = cookie => fetch(listener.origin + '/api/v1/' + path,
        { headers: { Origin: listener.origin, cookie }, signal: AbortSignal.timeout(5000) });
      assert.equal((await get(admin.cookie)).status, 401);
      const fresh = actor => sessions.issue({ ...actor.verified, generation: 2n }).cookie.split(';')[0];
      assert.equal((await get(fresh(other))).status, 404);
      const verified = fresh(admin);
      const after = await get(verified);
      assert.equal(after.status, 200);
      const [restored] = (await after.json()).messages;
      const params = { scope: [admin.id, admin.verified.deviceId, room, restored.sequence], wire: restored.ciphertext };
      const reader = await pageFor(trusted);
      const stranger = await pageFor(await browser.newContext());
      assert.equal(await stranger.evaluate(localEntry, params), null);
      assert.equal(await reader.evaluate(localEntry, { ...params, wire: params.wire + 'x' }), null);
      assert.equal(await reader.evaluate(localEntry, { ...params, scope: [other.id, ...scope.slice(1)] }), null);
      assert.equal(await reader.evaluate(localEntry, { ...params, action: 'corrupt' }), null);
      assert.equal(await reader.evaluate(localEntry, params), payload);
      await recovery.query('SELECT managed.reset_lineage($1,2)', [admin.id]);
      assert.equal((await get(verified)).status, 404);
      console.log('PASS previously read item after database restore and page replacement, separate profile denial and revocation', browser.version());
    } finally {
      await listener.close();
      await recovery.end();
    }
  } finally { await browser.close(); }
});
