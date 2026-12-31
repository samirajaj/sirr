import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { parseSignal, remaining } from '../lib/direct-signal.ts';
import { DirectRoom } from '../lib/direct-room.ts';

const sample = {
  version: 1, id: randomUUID(), ends: Date.now() + 300000, type: 'offer',
  sdp: ['v=0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'a=fingerprint:sha-256 ' + Array(32).fill('00').join(':'),
    'a=candidate:1 1 udp 1234 192.168.10.2 50100 typ host', ''].join('\r\n'),
};
const encoded = properties => Buffer.from(JSON.stringify({ ...sample, ...properties })).toString('base64url');

test('local signaling accepts one data channel, no public relays or expired invitations', () => {
  assert.deepEqual(parseSignal(encoded({}), 'offer'), sample);
  for (const data of [{ version: 2 }, { type: 'answer' }, { ends: Date.now() - 1 }, { id: 'x' },
    { sdp: sample.sdp.replace('192.168.10.2', '203.0.113.1') },
    { sdp: sample.sdp.replace('192.168.10.2', '127.0.0.1') },
    { sdp: sample.sdp.replace('typ host', 'typ relay') },
    { sdp: sample.sdp + 'm=audio 9 UDP/TLS/RTP/SAVPF 0\r\n' },
  ]) assert.throws(() => parseSignal(encoded(data), 'offer'));
  assert.throws(() => parseSignal('0'.repeat(12001), 'offer'));
});

test('moving wall time backwards cannot extend a direct room', context => {
  const end = Date.now() + 1000;
  const left = remaining(end);
  context.mock.method(Date, 'now', () => end - 7200000);
  assert.ok(left() <= 1000);
});

test('expiry is enforced on send even before the next timer tick and cannot be undone', context => {
  const end = Date.now() + 300000;
  let state;
  const room = new DirectRoom(true, end, view => { state = view; });
  try {
    assert.equal(state.count, 1);
    context.mock.method(Date, 'now', () => end);
    assert.equal(room.send('late'), false);
    assert.equal(state.ended, 'expired');
    assert.deepEqual(state.lines, []);
    room.end();
    assert.equal(state.ended, 'expired');
  } finally { room.end(); }
});
