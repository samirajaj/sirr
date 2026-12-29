import assert from 'node:assert/strict';
import test from 'node:test';
import { TemporaryRooms } from '../src/temporary/rooms.js';

function setup() {
  let time = 0;
  let sent = '';
  const rooms = new TemporaryRooms(async (_, code) => { sent = code; }, () => time);
  const issue = async (n = 0) => {
    const handle = await rooms.challenge('source-' + n, 'guest' + n + '@example.invalid');
    return { handle, code: sent };
  };
  const grant = async (n = 0) => {
    const { handle, code } = await issue(n);
    return rooms.verify(handle, code);
  };
  return { rooms, issue, grant, tick: (ms: number) => { time += ms; } };
}

test('verification is mandatory and a concurrent grant permits one allocation', async () => {
  const { rooms, issue } = setup();
  assert.throws(() => rooms.create('ip', ''), /DENIED/);
  const { handle, code } = await issue();
  assert.match(code, /^\d{8}$/);
  const grant = rooms.verify(handle, code);
  assert.throws(() => rooms.verify(handle, code), /DENIED/);
  for (const minutes of [NaN, 4, 5.5, 1441]) assert.throws(() => rooms.create('ip', grant, minutes), /INVALID/);
  const attempts = await Promise.allSettled([1, 2].map(async () => rooms.create('ip', grant, 5)));
  assert.equal(attempts.filter(a => a.status === 'fulfilled').length, 1);
  assert.throws(() => rooms.create('ip', grant), /DENIED/);
});

test('resend, attempt exhaustion and exact expiry invalidate the challenge or grant', async () => {
  const { rooms, issue, grant, tick } = setup();
  const old = await issue();
  const next = await issue();
  assert.throws(() => rooms.verify(old.handle, old.code), /DENIED/);
  for (let n = 0; n < 5; n++) assert.throws(() => rooms.verify(next.handle, 'invalid'), /DENIED/);
  assert.throws(() => rooms.verify(next.handle, next.code), /DENIED/);
  const expired = await issue();
  tick(300_000);
  assert.throws(() => rooms.verify(expired.handle, expired.code), /DENIED/);
  const pending = await grant();
  tick(120_000);
  assert.throws(() => rooms.create('ip', pending), /DENIED/);
});

test('delivery failure is redacted and never disables verification', async () => {
  const rooms = new TemporaryRooms(async () => { throw new Error('sensitive mail failure'); });
  await assert.rejects(rooms.challenge('ip', 'guest@example.invalid'), { message: 'UNAVAILABLE' });
  assert.throws(() => rooms.create('ip', ''), /DENIED/);
});

test('distinct owner authority, restart loss and operation-time deadlines', async () => {
  const { rooms, grant, tick } = setup();
  const first = rooms.create('ip', await grant(), 5);
  assert.throws(() => rooms.terminate(first.id, first.invitation), /DENIED/);
  assert.throws(() => rooms.requestJoin(first.id, first.owner), /DENIED/);
  assert.throws(() => setup().rooms.requestJoin(first.id, first.invitation), /ENDED/);
  tick(299_999);
  assert.equal(rooms.requestJoin(first.id, first.invitation), 300_000);
  tick(1);
  assert.throws(() => rooms.assertActive(first.id), /ENDED/);
  const second = rooms.create('ip', await grant(), 1440);
  rooms.terminate(second.id, second.owner);
  assert.throws(() => rooms.requestJoin(second.id, second.invitation), /ENDED/);
});

test('source budget and capacity are independent, with one allocation retry', async () => {
  const { rooms, grant } = setup();
  const first = rooms.create('ip', await grant());
  for (let i = 1; i < 3; i++) rooms.create('ip', await grant(i));
  const denied = await grant(3);
  assert.throws(() => rooms.create('ip', denied), /LIMITED/);
  for (let i = 4; i < 51; i++) rooms.create(String(i), await grant(i));
  const retry = await grant(51);
  assert.throws(() => rooms.create('other', retry), /LIMITED/);
  rooms.terminate(first.id, first.owner);
  assert.ok(rooms.create('other', retry).id);
});
