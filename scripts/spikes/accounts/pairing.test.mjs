import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { pairing } from './pairing.mjs';

const encode = value => Buffer.from(value).toString('base64');
const session = admin => ({ actor: { admin, id: randomUUID(), generation: '7' }, idle: Infinity, until: Infinity });
const pin = () => ({ identity: encode(randomUUID()), key: encode(randomUUID()), package: encode(randomUUID()) });

function trial() {
  const admin = session(true), user = session(false), room = randomUUID();
  const issued = new Map(), enrolled = new Set();
  const db = {
    async list() { return { accounts: [{ room, enabled: true }] }; },
    async enroll(id, peers, validate) {
      validate();
      assert.equal(id, room);
      assert.deepEqual(peers.map(p => p.actor.id), [admin.actor.id, user.actor.id]);
      for (const p of peers) enrolled.add(p.device);
    },
    async checkDevices(id, peers) {
      assert.equal(id, room);
      if (peers.some(p => !enrolled.has(p.device))) throw Error('DENIED');
    },
    async revoke(ids) { for (const id of ids) enrolled.delete(id); },
  };
  const pairs = pairing(db, {
    issue(principal) {
      assert.equal(principal.generation, 7n);
      assert.ok(enrolled.has(principal.deviceId));
      const cookie = randomUUID();
      issued.set(cookie, principal);
      return { cookie, csrf: randomUUID() };
    },
    handle: cookie => cookie,
    revoke: handle => issued.delete(handle),
  });
  const join = (actor, extra) => pairs.join(actor, { room, pin: pin(), formats: ['unknown'], ...extra });
  const step = (actor, action = 'poll') => pairs.step(actor, { action, welcome: encode('test') });
  async function ready() {
    await join(user);
    await join(admin);
    const roster = (await step(admin)).chat.roster;
    assert.deepEqual((await step(user)).chat.roster, roster);
    await step(user, 'confirm');
    assert.equal((await step(admin, 'confirm')).chat.stage, 'create');
    await step(admin, 'welcome');
    assert.equal((await step(user)).chat.stage, 'join');
  }
  return { admin, user, issued, enrolled, db, pairs, join, step, ready };
}

test('rejects foreign conversations, expired sessions, duplicate roles and reused public material', async () => {
  const { admin, user, join } = trial();
  await assert.rejects(join({ ...user, actor: null }), /DENIED/);
  await assert.rejects(join({ ...user, actor: { ...user.actor, temporary: true } }), /DENIED/);
  await assert.rejects(join(user, { room: randomUUID() }), /DENIED/);
  await assert.rejects(join({ ...user, idle: 0 }), /DENIED/);
  await assert.rejects(join(user, { pin: { ...pin(), package: 'x'.repeat(2052) } }), /DENIED/);
  const original = pin();
  await join(user, { pin: original });
  await assert.rejects(join(session(false)), /DENIED/);
  for (const key of Object.keys(original)) {
    await assert.rejects(join(admin, { pin: { ...pin(), [key]: original[key] } }), /DENIED/);
  }
  await join(admin);
});

test('one confirmation cannot issue a cookie, replace the roster or open a group', async () => {
  const { admin, user, issued, enrolled, join, step, pairs } = trial();
  await join(admin);
  await join(user);
  await assert.rejects(step(user, 'confirm'), /DENIED/);
  await step(admin);
  await step(admin, 'confirm');
  await assert.rejects(step(admin, 'welcome'), /DENIED/);
  await assert.rejects(step(user, 'opened'), /DENIED/);
  await assert.rejects(step(admin, 'confirm'), /DENIED/);
  await pairs.leave(user);
  await assert.rejects(step(admin), /DENIED/);
  assert.equal(issued.size + enrolled.size, 0);
});

test('departure during enrollment revokes late grants and issues no session', async () => {
  const { admin, user, issued, enrolled, db, pairs, ready, step } = trial();
  await ready();
  const enroll = db.enroll;
  db.enroll = async (...args) => { await enroll(...args); await pairs.leave(admin); };
  await assert.rejects(step(user, 'opened'), /DENIED/);
  assert.equal(issued.size + enrolled.size, 0);
});

test('a lost grant between the two cookie responses invalidates the first response', async () => {
  const { admin, user, issued, enrolled, ready, step } = trial();
  await ready();
  const first = await step(user, 'opened');
  assert.equal(issued.get(first.cookie).accountId, user.actor.id);
  enrolled.delete(issued.get(first.cookie).deviceId);
  await assert.rejects(step(admin), /DENIED/);
  assert.equal(issued.size + enrolled.size, 0);
});

test('only one issue per device and both handles are revoked on expiry or account change', async () => {
  for (const expire of [false, true]) {
    const { admin, user, issued, enrolled, pairs, step, ready } = trial();
    await ready();
    await step(user, 'opened');
    const result = await step(admin);
    assert.deepEqual(result.chat.formats, []);
    assert.equal(issued.get(result.cookie).accountId, admin.actor.id);
    await assert.rejects(step(admin), /DENIED/);
    await assert.rejects(step(user, 'opened'), /DENIED/);
    assert.equal(issued.size, 2);
    if (expire) user.until = 0;
    await pairs.sweep(expire ? undefined : user.actor.id);
    assert.equal(issued.size + enrolled.size, 0);
    await assert.rejects(step(admin), /DENIED/);
  }
});
