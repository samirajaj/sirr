import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { withProject } from './probe.mjs';

await withProject(new URL('restore.yml', import.meta.url), {}, async compose => {
  compose('up', '-d', '--wait', '--wait-timeout', '60', 'source');
  const container = compose('ps', '-q', 'source');
  const sql = async statement => (await promisify(execFile)('docker', [
    'exec', container, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', statement,
  ], { timeout: 20_000 })).stdout.trim();
  const migrations = new URL('../../apps/server/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    await sql(readFileSync(new URL(file, migrations), 'utf8'));
  }
  const admin = await sql("INSERT INTO managed.accounts (login,is_admin,enabled) VALUES ('admin',true,true) RETURNING id");
  const provision = login => sql(`BEGIN;
    INSERT INTO managed.accounts (login,is_admin,enabled,administrator_id,conversation_id)
    VALUES ('${login}',false,true,'${admin}',gen_random_uuid()) ON CONFLICT (login) DO NOTHING;
    SELECT pg_sleep(0.25);
    SELECT id, conversation_id FROM managed.accounts WHERE login='${login}'; COMMIT`);
  const attempts = await Promise.all(Array.from({ length: 4 }, () => provision('member')));
  assert.equal(new Set(attempts).size, 1);
  const [member, room] = attempts[0].split('|');
  const [other, foreign] = (await provision('other')).split('|');
  assert.notEqual(foreign, room);
  assert.equal(await sql('SELECT count(*) FROM managed.accounts WHERE NOT is_admin'), '2');
  const device = owner => sql(`INSERT INTO managed.devices(account_id,authorized) VALUES ('${owner}',true) RETURNING id`);
  const adminDevice = await device(admin);
  const ownDevice = await device(member);
  const foreignDevice = await device(other);
  for (const [account, key, id] of [[admin, adminDevice, room], [admin, adminDevice, foreign],
    [member, ownDevice, room], [other, foreignDevice, foreign]]) {
    assert.equal(await sql(`SELECT managed.enroll_future('${account}',1,'${key}','${id}')`), '1');
  }
  const object = await sql(`INSERT INTO managed.attachments(conversation_id) VALUES ('${room}') RETURNING id`);
  const access = (actor, key, conversation, file) => sql(
    `SELECT managed.can_access('${actor}',1,'${key}','${conversation}',${file ? "'" + file + "'" : 'NULL'})`,
  );
  assert.equal(await access(member, ownDevice, room), 't');
  assert.equal(await access(member, ownDevice, foreign), 'f');
  assert.equal(await access(member, foreignDevice, room), 'f');
  assert.equal(await access(member, ownDevice, room, object), 'f');
  await sql(`UPDATE managed.attachments SET finalized = true WHERE id = '${object}'`);
  assert.equal(await access(member, ownDevice, room, object), 'f');
  assert.equal(await access(admin, adminDevice, foreign), 't');
  assert.equal(await access(other, foreignDevice, foreign, object), 'f');
  assert.equal(await access(other, foreignDevice, room, object), 'f');
  assert.equal(await access(other, foreignDevice, foreign, randomUUID()), 'f');
  const command = randomUUID();
  const append = (id, payload, target = room) =>
    `SELECT managed.append_message('${member}',1,'${ownDevice}','${target}','${id}',decode('${payload}','hex'))`;
  const denied = code => error => error.stderr?.includes(code);
  await assert.rejects(sql(append(command, '1234', foreign)), denied('NOT_FOUND'));
  const receipts = await Promise.all(Array.from({ length: 4 }, () => sql(append(command, '1234'))));
  assert.deepEqual(receipts, ['1', '1', '1', '1']);
  await assert.rejects(sql(append(command, 'abcd')), denied('CONFLICT'));
  await sql(`BEGIN; ${append(randomUUID(), '2345')}; ROLLBACK`);
  assert.equal(await sql('SELECT count(*) FROM managed.outbox'), '1');
  assert.equal(await sql(append(randomUUID(), '3456')), '2');
  await sql(`INSERT INTO managed.objects(id,conversation_id,account_id,device_id,generation,command_id,expires_at,ciphertext)
    VALUES ('${object}','${room}','${member}','${ownDevice}',1,gen_random_uuid(),NULL,decode('12','hex'));
    UPDATE managed.messages SET attachment_id='${object}' WHERE conversation_id='${room}' AND sequence=2`);
  assert.equal(await access(member, ownDevice, room, object), 't');
  assert.equal(await access(admin, adminDevice, room, object), 't');
  assert.equal(await access(other, foreignDevice, foreign, object), 'f');
  assert.equal(await sql('SELECT count(*) FROM managed.messages'), '2');
  assert.equal(await sql('SELECT count(*) FROM managed.outbox'), '2');
  compose('restart', 'source');
  compose('up', '-d', '--wait', '--wait-timeout', '60', 'source');
  assert.equal(await sql(append(command, '1234')), '1');
  assert.equal(await sql("SELECT encode(ciphertext, 'hex') FROM managed.messages ORDER BY sequence"), '1234\n3456');
  console.log('PASS retry, conflict, rollback, ordered restart and outbox');
  await sql(`UPDATE managed.devices SET authorized = false WHERE id = '${foreignDevice}'`);
  assert.equal(await access(other, foreignDevice, foreign), 'f');
  await sql(`UPDATE managed.accounts SET generation = generation + 1, enabled = false WHERE id = '${member}'`);
  assert.equal(await access(member, ownDevice, room), 'f');
  await sql(`UPDATE managed.accounts SET enabled = true WHERE id = '${member}'`);
  assert.equal(await access(member, ownDevice, room, object), 'f');
  await assert.rejects(sql(append(command, '1234')), denied('NOT_FOUND'));
  console.log('PASS concurrent provisioning, membership, attachment ownership, revocation and stale session denial');
});
