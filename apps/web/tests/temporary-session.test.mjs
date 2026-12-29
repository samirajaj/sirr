import assert from 'node:assert/strict';
import test from 'node:test';
import { temporarySession } from '../components/temporary-session.ts';

function fixture(t, overrides = {}) {
  let socket;
  class Socket extends EventTarget {
    static OPEN = 1;
    protocol = 'sirr.v1';
    readyState = 1;
    bufferedAmount = 0;
    sent = [];
    constructor(url, protocol) {
      super();
      assert.equal(url, 'wss://local.invalid/api/v1/rooms/live');
      assert.equal(protocol, this.protocol);
      socket = this;
    }
    send(value) { this.sent.push(value); }
    close() { this.readyState = 3; }
    receive(data) { this.dispatchEvent(new MessageEvent('message', { data })); }
  }
  for (const [key, value] of Object.entries({
    window: new EventTarget(), location: { host: 'local.invalid' }, WebSocket: Socket,
  })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, key, saved);
      else delete globalThis[key];
    });
  }
  const display = t.mock.fn(), ended = t.mock.fn(), discard = t.mock.fn();
  const group = { discard, seal: async bytes => bytes, open: async bytes => bytes, ...overrides };
  const session = temporarySession('room.invitation', 'ticket', group, display, ended);
  t.after(session.close);
  function join() {
    socket.dispatchEvent(new Event('open'));
    assert.deepEqual(socket.sent, ['room.invitation.ticket']);
    socket.receive('joined');
  }
  return { socket, session, join, display, ended, discard };
}

test('an unanswered admission settles even when the socket never emits close', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, socket, discard, ended } = fixture(t);
  t.mock.timers.tick(10_000);
  assert.equal(await session.ready, false);
  socket.dispatchEvent(new Event('open'));
  socket.dispatchEvent(new Event('close'));
  assert.deepEqual(socket.sent, []);
  assert.equal(discard.mock.callCount(), 1);
  assert.equal(ended.mock.callCount(), 1);
});

test('refuse a missing subprotocol before disclosing an invitation', async t => {
  const { session, socket } = fixture(t);
  socket.protocol = '';
  socket.dispatchEvent(new Event('open'));
  assert.equal(await session.ready, false);
  assert.deepEqual(socket.sent, []);
});

test('navigation during a pending send never transmits the late result', async t => {
  let finish;
  const { session, join, socket, discard } = fixture(t, {
    seal: bytes => new Promise(resolve => { finish = () => resolve(bytes); }),
  });
  join();
  assert.equal(await session.ready, true);
  const sending = session.send('delayed');
  await Promise.resolve();
  window.dispatchEvent(new Event('pagehide'));
  finish();
  assert.equal(await sending, false);
  assert.equal(await session.send('after exit'), false);
  assert.equal(socket.sent.length, 1);
  assert.equal(discard.mock.callCount(), 1);
});

test('bounded queues close once and discard late plaintext', async t => {
  let finish;
  const { session, join, socket, ended, display } = fixture(t, {
    open: bytes => new Promise(resolve => { finish = () => resolve(bytes); }),
  });
  join();
  socket.receive(new ArrayBuffer(1));
  await Promise.resolve();
  for (let i = 0; i < 32; i++) socket.receive(new ArrayBuffer(1));
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(display.mock.callCount(), 0);
  assert.equal(ended.mock.callCount(), 1);
  assert.equal(await session.send('late'), false);
});

test('acknowledged sessions clear the deadline and reject empty envelopes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { session, join, socket, ended } = fixture(t);
  join();
  t.mock.timers.tick(11_000);
  assert.equal(await session.send('still here'), true);
  assert.equal(ended.mock.callCount(), 0);
  socket.receive(new ArrayBuffer(0));
  assert.equal(ended.mock.callCount(), 1);
});
