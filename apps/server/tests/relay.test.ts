import assert from 'node:assert/strict';
import test from 'node:test';
import { TemporaryRooms } from '../src/temporary/rooms.js';
import { TemporaryRelay, type RelayPeer } from '../src/temporary/relay.js';

function peer() {
  return {
    closed: false, count: 0,
    queuedBytes: () => 0, queuedFrames: () => 0,
    offer(_frame: Uint8Array) { this.count++; return true; },
    close() { this.closed = true; },
  };
}

async function setup() {
  let now = 0;
  let code = '';
  const rooms = new TemporaryRooms(async (_, value) => { code = value; }, () => now);
  const challenge = await rooms.challenge('local', 'guest@example.invalid');
  const room = rooms.create('local', rooms.verify(challenge, code), 5);
  const approved = new Set<RelayPeer>();
  const relay = new TemporaryRelay(rooms, (_, p) => approved.has(p), () => now);
  function enter(p = peer()) {
    approved.add(p);
    relay.join(room.id, room.invitation, p);
    return p;
  }
  return { relay, rooms, room, approved, enter, advance(ms: number) { now += ms; } };
}

test('invitation alone never joins, send and receive recheck current admission', async () => {
  const { relay, room, approved, enter } = await setup();
  const frame = new Uint8Array([1, 2, 3]);
  const sender = enter();
  const recipient = enter();
  assert.throws(() => relay.join(room.id, room.invitation, peer()), /DENIED/);
  relay.forward(room.id, sender, frame);
  const late = enter();
  assert.equal(late.count, 0);
  approved.delete(recipient);
  relay.forward(room.id, sender, frame);
  assert.equal(recipient.count, 1);
  assert.equal(recipient.closed, true);
  assert.equal(late.count, 1);
  approved.delete(sender);
  assert.throws(() => relay.forward(room.id, sender, frame), /DENIED/);
});

test('reconnecting cannot reset the room join budget', async () => {
  const { relay, room, enter, advance } = await setup();
  for (let i = 0; i < 16; i++) relay.leave(room.id, enter());
  assert.throws(() => enter(), /LIMITED/);
  advance(1000);
  assert.ok(enter());
});

test('deadline is checked after inspecting queues and before the handoff', async () => {
  const { relay, room, enter, advance } = await setup();
  const sender = enter();
  const receiver = enter({ ...peer(), queuedBytes() { advance(300_000); return 0; } });
  assert.throws(() => relay.forward(room.id, sender, new Uint8Array(1)), /ENDED/);
  assert.equal(receiver.count, 0);
  assert.ok(receiver.closed && sender.closed);
});

test('revocation during queue inspection blocks delivery to a stale participant', async () => {
  for (const revokeSender of [true, false]) {
    const { relay, room, approved, enter } = await setup();
    const sender = enter();
    const receiver = enter({
      ...peer(),
      queuedFrames() { approved.delete(revokeSender ? sender : this); return 0; },
    });
    const valid = enter();
    const deliver = () => relay.forward(room.id, sender, new Uint8Array(1));
    if (revokeSender) assert.throws(deliver, /DENIED/);
    else {
      deliver();
      assert.ok(receiver.closed);
    }
    assert.equal(receiver.count, 0);
    assert.equal(valid.count, revokeSender ? 0 : 1);
  }
});

test('operation-time expiry and explicit termination close peers without a timer', async () => {
  for (const terminate of [true, false]) {
    const { relay, rooms, room, enter, advance } = await setup();
    const a = enter();
    const b = enter();
    if (terminate) rooms.terminate(room.id, room.owner);
    else advance(300_000);
    assert.throws(() => relay.forward(room.id, a, new Uint8Array(1)), /ENDED/);
    assert.equal(b.count, 0);
    assert.ok(a.closed && b.closed);
    assert.throws(() => enter(), /ENDED/);
    relay.sweep();
  }
});

test('bounded fan-out isolates failing and slow receivers and rejects overload', async () => {
  const { relay, room, enter, advance } = await setup();
  const a = enter();
  const slow = enter({ ...peer(), queuedFrames: () => 32 });
  const full = enter({ ...peer(), queuedBytes: () => 262_144 });
  const broken = enter({ ...peer(), offer: () => { throw new Error('transport failed'); } });
  const healthy = Array.from({ length: 4 }, () => enter());
  assert.throws(() => enter(), /LIMITED/);
  assert.throws(() => relay.forward(room.id, a, new Uint8Array(16_385)), /INVALID/);
  for (let i = 0; i < 10; i++) relay.forward(room.id, a, new Uint8Array(16_384));
  assert.ok(slow.closed && full.closed && broken.closed);
  assert.ok(healthy.every(p => p.count === 10));
  assert.throws(() => relay.forward(room.id, a, new Uint8Array(1)), /LIMITED/);
  advance(1000);
  relay.forward(room.id, a, new Uint8Array(1));
  relay.leave(room.id, a);
  assert.throws(() => relay.forward(room.id, a, new Uint8Array(1)), /DENIED/);
});
