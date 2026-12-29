import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { withConversations } from './conversations.mjs';
import { testGroup } from '../spikes/test-group.mjs';

await withConversations(async ({ pool, member, admin, other, sessions, request }) => {
  const room = member.room;
  const path = 'conversations/' + room + '/messages';
  const page = async actor => (await request(actor, path)).json();
  const headers = () => ({ 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/octet-stream' });
  const message = Buffer.from(randomUUID());
  const conversation = await testGroup([admin.verified.deviceId, member.verified.deviceId], room);
  const body = await conversation.send(0, message);
  const upload = await request(admin, 'conversations/' + room + '/uploads',
    { method: 'POST', body: Buffer.alloc(1), headers: { ...headers(), 'X-Sirr-Bytes': '1' } });
  const { attachmentId } = await upload.json();
  const file = 'conversations/' + room + '/attachments/' + attachmentId + '/content';
  assert.equal((await request(admin, path, { method: 'POST', body,
    headers: { ...headers(), 'X-Sirr-Upload': attachmentId } })).status, 201);
  const stored = (await page(member)).messages[0].ciphertext;
  const received = await conversation.receive(1, Buffer.from(stored, 'base64url'));
  assert.ok(received.equals(message));

  async function enroll(owner, generation) {
    const { rows: [device] } = await pool.query(
      'INSERT INTO managed.devices (account_id,authorized) VALUES ($1,true) RETURNING id', [owner.id]);
    const verified = { accountId: owner.id, deviceId: device.id, generation };
    const access = sessions.issue(verified);
    const actor = { ...access, id: owner.id, cookie: access.cookie.split(';')[0], verified };
    assert.equal((await request(actor, path)).status, 404);
    await pool.query('SELECT managed.enroll_future($1,$2,$3,$4)', [owner.id, generation, device.id, room]);
    assert.deepEqual((await page(actor)).messages, []);
    assert.equal((await request(actor, file)).status, 404);
    return actor;
  }
  const target = await enroll(member, 1n);
  const ask = async actor => (await pool.query(
    'SELECT managed.request_history($1,$2,$3,$4,1) AS id',
    [actor.id, actor.verified.generation, actor.verified.deviceId, room])).rows[0].id;
  const confirm = (source, dest, id, first = 1) => pool.query('SELECT managed.confirm_history($1,$2,$3,$4,$5,$6,$7)',
    [source.id, source.verified.generation, source.verified.deviceId, dest.verified.deviceId, room, id, first]);
  const id = await ask(target);
  await assert.rejects(ask(target), /CONFLICT/);
  for (const actor of [target, other, admin]) await assert.rejects(confirm(actor, target, id), /NOT_FOUND/);
  await assert.rejects(confirm(member, target, id, 2), /NOT_FOUND/);

  // A separate same-account MLS fixture carries one consented historical item.
  const transfer = await testGroup([member.verified.deviceId, target.verified.deviceId], id);
  const sealed = await transfer.send(0, received);
  const imported = await transfer.receive(1, sealed);
  assert.ok(imported.equals(message));
  await confirm(member, target, id);
  await assert.rejects(confirm(member, target, id), /NOT_FOUND/);
  assert.equal((await page(target)).messages[0].ciphertext, stored);
  assert.equal((await request(target, file)).status, 200);
  const extra = await enroll(member, 1n);
  const expired = await ask(extra);
  await pool.query("UPDATE managed.history_requests SET expires_at=clock_timestamp()-interval '1 second'");
  await assert.rejects(confirm(member, extra, expired), /NOT_FOUND/);
  assert.notEqual(await ask(extra), expired);
  const reset = () => pool.query('SELECT managed.reset_lineage($1,1)', [member.id]);
  const attempts = await Promise.allSettled([reset(), reset()]);
  assert.equal(attempts.filter(a => a.status === 'fulfilled').length, 1);
  assert.equal((await pool.query('SELECT count(*) FROM managed.history_requests')).rows[0].count, '0');
  for (const actor of [member, target, extra]) assert.equal((await request(actor, path)).status, 404);
  const fresh = await enroll(member, 2n);
  const freshRequest = await ask(fresh);
  await assert.rejects(confirm(member, fresh, freshRequest), /NOT_FOUND/);
  assert.equal((await page(admin)).messages.length, 1);
  const future = await testGroup([admin.verified.deviceId, fresh.verified.deviceId], randomUUID());
  const next = Buffer.from(randomUUID());
  assert.equal((await request(admin, path, {
    method: 'POST', headers: headers(), body: await future.send(0, next),
  })).status, 201);
  const visible = (await page(fresh)).messages;
  assert.deepEqual(visible.map(m => m.sequence), ['2']);
  assert.ok((await future.receive(1, Buffer.from(visible[0].ciphertext, 'base64url'))).equals(next));
  assert.equal((await page(admin)).messages.length, 2);
  console.log('PASS scoped history, single-use same-account transfer, concurrent loss, attachment denial and future-only access');
});
