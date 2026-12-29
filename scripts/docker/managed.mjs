import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { withProject } from './probe.mjs';

await withProject(new URL('restore.yml', import.meta.url), {}, async compose => {
  compose('up', '-d', '--wait', '--wait-timeout', '60', 'source');
  const container = compose('ps', '-q', 'source');
  const sql = async statement => (await promisify(execFile)('docker', [
    'exec', container, 'psql', '-XAtq', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', statement,
  ], { timeout: 20_000 })).stdout.trim();
  const migration = name => readFileSync(new URL('../../apps/server/migrations/' + name, import.meta.url), 'utf8');
  await sql(migration('001-managed-conversations.sql'));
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
  const object = await sql(`INSERT INTO managed.attachments(conversation_id) VALUES ('${room}') RETURNING id`);
  const access = (actor, key, conversation, file) => sql(
    `SELECT managed.can_access('${actor}',1,'${key}','${conversation}',${file ? "'" + file + "'" : 'NULL'})`,
  );
  assert.equal(await access(member, ownDevice, room), 't');
  assert.equal(await access(member, ownDevice, foreign), 'f');
  assert.equal(await access(member, foreignDevice, room), 'f');
  assert.equal(await access(member, ownDevice, room, object), 'f');
  await sql(`UPDATE managed.attachments SET finalized = true WHERE id = '${object}'`);
  assert.equal(await access(member, ownDevice, room, object), 't');
  assert.equal(await access(admin, adminDevice, room, object), 't');
  assert.equal(await access(admin, adminDevice, foreign), 't');
  assert.equal(await access(other, foreignDevice, foreign, object), 'f');
  assert.equal(await access(other, foreignDevice, room, object), 'f');
  assert.equal(await access(other, foreignDevice, foreign, randomUUID()), 'f');
  await sql(`UPDATE managed.devices SET authorized = false WHERE id = '${foreignDevice}'`);
  assert.equal(await access(other, foreignDevice, foreign), 'f');
  await sql(`UPDATE managed.accounts SET generation = generation + 1, enabled = false WHERE id = '${member}'`);
  assert.equal(await access(member, ownDevice, room), 'f');
  await sql(`UPDATE managed.accounts SET enabled = true WHERE id = '${member}'`);
  assert.equal(await access(member, ownDevice, room, object), 'f');
  console.log('PASS concurrent provisioning, membership, attachment ownership, revocation and stale session denial');
});
