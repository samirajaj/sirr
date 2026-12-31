import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate } from '../../apps/server/migrate.mjs';
import { transaction } from '../../apps/server/dist/accounts/sessions.js';
import { Denied } from '../../apps/server/dist/accounts/credentials.js';
import { textCommand } from '../../apps/server/dist/managed/text.js';
import { withTestDatabase } from './conversations.mjs';

const opaque = bytes => randomBytes(bytes).toString('base64url');

await withTestDatabase(async ({ pool }) => {
  await migrate(pool);
  const admin = (await pool.query("INSERT INTO managed.accounts(login, is_admin, enabled) VALUES ('admin',true,true) " +
    "RETURNING id, login, generation, is_admin AS admin")).rows[0];
  const [member, stranger] = (await pool.query('INSERT INTO managed.accounts(login,is_admin,enabled,administrator_id,conversation_id) ' +
    "VALUES ('alice',false,true,$1,gen_random_uuid()),('brian',false,true,$1,gen_random_uuid()) " +
    "RETURNING id, login, generation, is_admin AS admin, conversation_id AS room", [admin.id])).rows;
  const device = actor => {
    const proof = opaque(32);
    const target = actor.admin ? member.login : admin.login;
    return (action, data = {}) => transaction(pool, client => textCommand(client, actor,
      { action, room: member.room, target, proof, ...data }));
  };
  const a = device(admin), b = device(member), c = device(stranger);
  await assert.rejects(device({ ...member, temporary: true })('locate'), Denied);
  await assert.rejects(c('bind', { key: opaque(150) }), Denied);
  await assert.rejects(b('locate', { target: stranger.login }), Denied);
  assert.equal((await a('bind', { key: opaque(150) })).state, 'waiting');
  const first = await b('bind', { key: opaque(150) });
  const second = await a('read');
  assert.equal(first.peer, second.id);
  assert.equal((await a('approve', second)).state, 'compare');
  const message = () => ({ command: randomUUID(), ciphertext: opaque(200), peer: second.peer });
  assert.equal((await a('send', message())).state, 'compare');
  assert.equal((await b('approve', first)).state, 'ready');
  await assert.rejects(c('read'), Denied);
  await assert.rejects(device(member)('read'), Denied);
  await assert.rejects(b('read', { before: '0' }), Denied);
  const envelope = message();
  const receipts = await Promise.all([a('send', envelope), a('send', envelope)]);
  assert.deepEqual(receipts, [{ state: 'sent', sequence: '1' }, { state: 'sent', sequence: '1' }]);
  await assert.rejects(a('send', { ...envelope, ciphertext: opaque(200) }), /CONFLICT/);
  for (let i=0; i<31; i++) await a('send', message());
  const latest = await b('read');
  assert.equal(latest.more, true);
  assert.equal(latest.messages.length, 30);
  const older = await b('read', { before: latest.messages[0].sequence });
  assert.deepEqual(older.messages.map(m => m.sequence), ['1','2']);
  assert.equal(older.more, false);
  assert.equal((await b('read', { after: '31' })).messages[0].sequence, '32');
  const voice = { ...message(), audio: opaque(400_000) };
  await assert.rejects(a('voice-send', { ...voice, audio: opaque(500_001) }), Denied);
  const saved = await a('voice-send', voice);
  assert.equal(saved.state, 'sent');
  assert.deepEqual(await a('voice-send', voice), saved);
  await assert.rejects(a('voice-send', { ...voice, audio: opaque(160) }), Denied);
  await assert.rejects(a('send', voice), Denied);
  await assert.rejects(a('voice-send', { ...envelope, audio: voice.audio }), Denied);
  const { attachment } = (await b('read', { after: '32' })).messages[0];
  assert.ok(attachment);
  const loaded = await b('voice-load', { attachment });
  assert.ok(loaded.audio === voice.audio);
  await assert.rejects(c('voice-load', { attachment }), Denied);
  assert.equal((await pool.query('SELECT 1 FROM managed.objects')).rowCount, 1);
  assert.equal((await pool.query('SELECT 1 FROM managed.attachments WHERE finalized')).rowCount, 1);
  const fill = await pool.query(
    'INSERT INTO managed.objects(conversation_id, account_id, device_id, generation, command_id, ciphertext) ' +
    "SELECT $1,$2,$3,$4,gen_random_uuid(),repeat('x',4800000)::bytea FROM generate_series(1,2) RETURNING id",
    [member.room, admin.id, second.id, admin.generation]);
  assert.equal((await a('voice-send', { ...message(), audio: voice.audio })).state, 'quota');
  assert.deepEqual(await a('voice-send', voice), saved);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM managed.messages')).rows[0].n, 33);
  await pool.query('DELETE FROM managed.objects WHERE id=ANY($1::uuid[])', [fill.rows.map(r => r.id)]);
  const fresh = device(member);
  const key = opaque(150);
  const prompt = await fresh('bind', { key });
  assert.equal(prompt.state, 'elsewhere');
  await assert.rejects(fresh('replace', { key, previous: randomUUID() }), Denied);
  const next = await fresh('replace', { key, previous: prompt.previous });
  assert.equal(next.state, 'compare');
  await assert.rejects(b('read'), Denied);
  await assert.rejects(a('approve', second), Denied);
  await fresh('approve', next);
  assert.deepEqual((await a('approve', await a('read'))).messages, []);
  assert.deepEqual((await fresh('read')).messages, []);
  await assert.rejects(b('voice-load', { attachment }), Denied);
  await assert.rejects(fresh('voice-load', { attachment }), Denied);
  await assert.rejects(a('voice-load', { attachment }), Denied);
  await assert.rejects(a('send', message()), Denied);
  await pool.query('UPDATE managed.accounts SET generation=generation+1 WHERE id=$1', [admin.id]);
  assert.equal((await fresh('read')).state, 'waiting');
  await assert.rejects(a('read'), Denied);
  assert.equal((await pool.query('SELECT 1 FROM managed.device_history')).rowCount, 0);
  console.log('PASS managed text isolation, paging, concurrent replay, replacement and reset');
}, false);
