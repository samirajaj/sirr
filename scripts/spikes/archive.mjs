// Isolated local archive experiment. No live credentials or production imports.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withTestProfile } from './browser-profile.mjs';
import { withConversations } from '../docker/conversations.mjs';
import { preparePostgresRestore, readRestoreAuthority } from '../../apps/server/dist/managed/postgres-recovery.js';
import { listenManaged } from '../../apps/server/dist/managed/gateway.js';
import { testGroup } from './test-group.mjs';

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

await withConversations(async ({ pool, member, admin, other, request, compose, connect }) => {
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
  await withTestProfile(async restart => {
    async function pageFor(context) {
      const page = await context.newPage();
      await page.route('**/*', route => route.fulfill({ body: '<main></main>', contentType: 'text/html' }));
      await page.goto('http://127.0.0.1');
      return page;
    }
    const trusted = await restart();
    const original = await pageFor(trusted);
    assert.ok(await original.evaluate(localEntry, {
      action: 'save', scope, wire: message.ciphertext, text: opened.toString(),
    }));
    opened.fill(0);
    await trusted.close();
    await pool.query('SELECT managed.request_history($1,1,$2,$3,1)',
      [admin.id, admin.verified.deviceId, room]);
    await pool.query(`INSERT INTO managed.objects(conversation_id, account_id, device_id, generation, command_id, ciphertext)
      VALUES ($1,$2,$3,1,gen_random_uuid(),$4)`, [room, member.id, member.verified.deviceId, Buffer.from([1])]);
    const db = (...args) => compose('exec', '-T', 'postgres', ...args);
    db('pg_dump', '-U', 'sirr_dev', '-Fc', '-f', '/tmp/archive.dump', 'sirr_dev');
    db('createdb', '-U', 'sirr_dev', 'recovered');
    db('pg_restore', '-U', 'sirr_dev', '-d', 'recovered', '--single-transaction', '/tmp/archive.dump');
    const recovery = connect('recovered');
    let listener;
    try {
      const current = await readRestoreAuthority(pool, 17n);
      const prepare = record => preparePostgresRestore(recovery, record, 17n);
      await assert.rejects(prepare(null), /RECOVERY_BLOCKED/);
      await assert.rejects(prepare({ ...current, revision: 16n }), /RECOVERY_BLOCKED/);
      await assert.rejects(prepare({ ...current, grants: current.grants.slice(1) }), /RECOVERY_BLOCKED/);
      const counters = async () => (await recovery.query(`SELECT
        (SELECT min(generation)::int FROM managed.accounts) AS generation,
        (SELECT count(*)::int FROM managed.history_requests) AS approvals,
        (SELECT count(*)::int FROM managed.objects WHERE expires_at IS NOT NULL) AS pending`)).rows[0];
      // Force the last write to fail after cleanup and check atomic rollback.
      await recovery.query('ALTER TABLE managed.accounts ADD CONSTRAINT stop_rotation CHECK (generation=1)');
      await assert.rejects(prepare(current), { code: '23514' });
      assert.deepEqual(await counters(), { generation: 1, approvals: 1, pending: 1 });
      await recovery.query('ALTER TABLE managed.accounts DROP CONSTRAINT stop_rotation');
      const sessions = await prepare(current);
      assert.deepEqual(await counters(), { generation: 2, approvals: 0, pending: 0 });
      await assert.rejects(prepare(current), /RECOVERY_BLOCKED/);
      listener = await listenManaged(recovery, sessions);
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
      const reopened = await restart();
      const reader = await pageFor(reopened);
      await withTestProfile(async otherProfile => {
        const stranger = await pageFor(await otherProfile());
        assert.equal(await stranger.evaluate(localEntry, params), null);
      });
      assert.equal(await reader.evaluate(localEntry, { ...params, wire: params.wire + 'x' }), null);
      assert.equal(await reader.evaluate(localEntry, { ...params, scope: [other.id, ...scope.slice(1)] }), null);
      assert.equal(await reader.evaluate(localEntry, { ...params, action: 'corrupt' }), null);
      assert.equal(await reader.evaluate(localEntry, params), payload);
      await recovery.query('SELECT managed.reset_lineage($1,2)', [admin.id]);
      assert.equal((await get(verified)).status, 404);
      await listener.close();
      listener = undefined;
      // A pre-revocation backup must not start with the live authority.
      await pool.query('SELECT managed.reset_lineage($1,1)', [admin.id]);
      const revoked = await readRestoreAuthority(pool, 18n);
      db('createdb', '-U', 'sirr_dev', 'stale');
      db('pg_restore', '-U', 'sirr_dev', '-d', 'stale', '--single-transaction', '/tmp/archive.dump');
      const stale = connect('stale');
      try {
        await assert.rejects(preparePostgresRestore(stale, revoked, 18n), /RECOVERY_BLOCKED/);
        assert.equal((await stale.query('SELECT min(generation)::int AS n FROM managed.accounts')).rows[0].n, 1);
      } finally { await stale.end(); }
      console.log('PASS browser process restart, restored history, rollback, independent profile and revoked snapshot denial',
        reopened.browser().version());
    } finally {
      await listener?.close();
      await recovery.end();
    }
  });
});
