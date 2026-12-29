import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { withConversations } from './conversations.mjs';

await withConversations(async ({ pool, admin, member, other, request, objects }) => {
  const base = 'conversations/' + member.room + '/';
  const bytes = randomBytes(100_000);
  const send = (actor, data = bytes, size = data.length, key = randomUUID(), room = member.room) =>
    request(actor, 'conversations/' + room + '/uploads', { method: 'POST', body: data, headers: {
      'Idempotency-Key': key, 'X-Sirr-Bytes': String(size), 'Content-Type': 'application/octet-stream',
    } });
  const cancel = (actor, id) => request(actor, base + 'uploads/' + id, { method: 'DELETE' });
  const load = (actor, id, headers) => request(actor, base + 'attachments/' + id + '/content', { headers });
  const envelope = randomBytes(128);
  const commit = (actor, id, key = randomUUID()) => request(actor, base + 'messages', {
    method: 'POST', body: envelope, headers: { 'Content-Type': 'application/octet-stream',
      'Idempotency-Key': key, 'X-Sirr-Upload': id },
  });
  assert.equal((await send(other)).status, 404);
  assert.equal((await send(member, bytes, 5_000_001)).status, 413);
  assert.equal((await send(member, bytes, 99_999)).status, 413);
  assert.equal((await send(member, bytes, 100_001)).status, 400);
  const race = await Promise.all([send(admin), send(member)]);
  assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
  const winner = race.findIndex(r => r.status === 201);
  const { attachmentId: staged } = await race[winner].json();
  const [owner, peer] = winner ? [member, admin] : [admin, member];
  assert.equal((await load(owner, staged)).status, 404);
  assert.equal((await cancel(peer, staged)).status, 404);
  assert.equal((await commit(peer, staged)).status, 404);
  assert.equal((await pool.query('SELECT count(*) FROM managed.outbox')).rows[0].count, '0');
  assert.equal((await cancel(owner, staged)).status, 200);
  const item = await (await send(member)).json();
  await pool.query("UPDATE managed.objects SET expires_at=clock_timestamp()-interval '1 second'");
  assert.equal((await commit(member, item.attachmentId)).status, 404);
  await objects.sweep();
  assert.equal((await pool.query('SELECT count(*) FROM managed.objects')).rows[0].count, '0');
  const key = randomUUID();
  const { attachmentId } = await (await send(member, bytes, bytes.length, key)).json();
  assert.equal((await (await send(member, bytes, bytes.length, key)).json()).attachmentId, attachmentId);
  assert.equal((await send(member, Buffer.from([1]), 1, key)).status, 409);
  const command = randomUUID();
  assert.equal((await commit(member, attachmentId, command)).status, 201);
  assert.equal((await commit(member, attachmentId, command)).status, 200);
  assert.equal((await commit(member, randomUUID(), command)).status, 409);
  assert.equal((await cancel(member, attachmentId)).status, 404);
  assert.equal((await load(other, attachmentId)).status, 404);
  assert.equal((await load(admin, attachmentId, { Range: 'bytes=0-50' })).status, 400);
  const media = await load(admin, attachmentId);
  assert.equal(media.headers.get('cache-control'), 'no-store');
  assert.ok(Buffer.from(await media.arrayBuffer()).equals(bytes));
  assert.equal((await send(other, bytes, bytes.length, randomUUID(), other.room)).status, 409);
  const page = await (await request(admin, base + 'messages')).json();
  assert.equal(page.messages[0].attachmentId, attachmentId);
  await pool.query('UPDATE managed.devices SET authorized=false WHERE id=$1', [admin.verified.deviceId]);
  assert.equal((await load(admin, attachmentId)).status, 404);
  console.log('PASS byte counts, quota race, rollback, cancellation, expiry, retry and authorized private download');
}, [100_000, 150_000]);
