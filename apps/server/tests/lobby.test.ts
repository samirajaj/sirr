import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import type { WebSocket } from 'ws';
import { RoomLobby } from '../src/temporary/lobby.js';
import { TemporaryRooms } from '../src/temporary/rooms.js';

async function setup() {
  let now = 0, code = '', count = 0;
  const rooms = new TemporaryRooms(async (_, c) => { code = c; }, () => now);
  const challenge = await rooms.challenge('local', 'room@example.invalid');
  const { id: room, invitation, owner } = rooms.create('local', rooms.verify(challenge, code), 5);
  const lobby = new RoomLobby(rooms);
  function join(extra: Record<string, string> = {}) {
    const id = ++count;
    const value = (type: string) => Buffer.from(type + id).toString('base64');
    class Socket extends EventEmitter {
      OPEN = 1;
      readyState = 1;
      bufferedAmount = 0;
      events: Array<Record<string, unknown>> = [];
      frames = 0;
      send(payload: string | Buffer, ...args: unknown[]) {
        if (typeof payload === 'string') this.events.push(JSON.parse(payload));
        else this.frames++;
        (args.at(-1) as () => void)();
      }
      terminate() { if (this.readyState === 1) { this.readyState = 3; this.emit('close'); } }
      post(op: string, fields = {}) { this.emit('message', Buffer.from(JSON.stringify({ op, ...fields })), false); }
      frame() { this.emit('message', Buffer.from([1]), true); }
      get latest() { return this.events.at(-1)!; }
    }
    const socket = new Socket();
    lobby.connect(socket as unknown as WebSocket);
    socket.post('enter', { room, invitation, alias: '', key: value('key'), identity: value('id'), package: value('pkg'), ...extra });
    return socket;
  }
  return { join, owner, invitation, expire() { now = 300_000; lobby.sweep(); } };
}

test('only the owner can freeze or prune the exact waiting list, invitation is not ownership', async () => {
  const { join, owner, invitation } = await setup();
  assert.equal(join({ owner: invitation }).readyState, 3);
  assert.equal(join().readyState, 3);
  const host = join({ owner });
  assert.equal(join({ invitation: owner }).readyState, 3);
  const guest = join();
  const revision = host.latest.revision;
  const bad = join();
  bad.post('lock', { revision: host.latest.revision });
  assert.equal(bad.readyState, 3);
  assert.equal(guest.latest.count, 2);
  host.post('lock', { revision });
  assert.equal(guest.readyState, 3);
});

test('reject a pending guest, bound membership, refuse frames until all participants have opened', async () => {
  const { join, owner } = await setup();
  const host = join({ owner });
  const denied = join();
  const [{ id }] = host.latest.requests as [{ id: string }];
  host.post('reject', { id, revision: host.latest.revision });
  assert.equal(denied.readyState, 3);
  const guests = Array.from({ length: 7 }, () => join());
  assert.equal(join().readyState, 3);
  host.post('lock', { revision: host.latest.revision });
  assert.equal(guests[0]!.latest.op, 'compare');
  assert.equal(join().readyState, 3);
  host.frame();
  for (const guest of guests) {
    assert.equal(guest.frames, 0);
    assert.equal(guest.readyState, 3);
  }
});

test('three confirmations, welcome, all openings and expiration are enforced in order', async () => {
  const { join, owner, expire } = await setup();
  const host = join({ owner }), first = join(), second = join();
  host.post('lock', { revision: host.latest.revision });
  host.post('confirm');
  first.post('confirm');
  assert.equal(host.latest.op, 'compare');
  second.post('confirm');
  assert.equal(host.latest.op, 'create');
  host.post('welcome', { welcome: 'YQ==' });
  first.post('opened');
  assert.equal(first.latest.op, 'welcome');
  second.post('opened');
  assert.equal(first.latest.op, 'live');
  first.frame();
  assert.equal(second.frames, 1);
  expire();
  assert.equal(host.readyState, 3);
  assert.equal(first.readyState, 3);
  assert.equal(second.readyState, 3);
});

test('a disconnect or expiry during comparison invalidates every confirmation', async () => {
  for (const disconnect of [true, false]) {
    const { join, owner, expire } = await setup();
    const host = join({ owner }), guest = join();
    host.post('lock', { revision: host.latest.revision });
    host.post('confirm');
    if (disconnect) guest.terminate();
    else expire();
    assert.equal(host.readyState, 3);
    assert.equal(guest.readyState, 3);
  }
});
