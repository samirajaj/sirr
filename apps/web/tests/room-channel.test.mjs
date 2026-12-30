import assert from 'node:assert/strict';
import test from 'node:test';
import { rosterCode } from '../components/room-channel.ts';

const pin = n => ({ identity: 'member' + n, key: 'key' + n, package: 'package' + n, alias: '' });
const host = pin(0), guest = pin(1);
const pins = [host, guest, pin(2)];

test('the comparison binds the room, host, ordering, aliases and every credential', async () => {
  const code = await rosterCode('room', pins, host, true);
  assert.match(code, /^[0-9A-F]{4}( [0-9A-F]{4}){7}$/);
  assert.equal(code, await rosterCode('room', pins, guest, false));
  assert.notEqual(code, await rosterCode('next', pins, guest, false));
  assert.notEqual(code, await rosterCode('room', [host, pins[2], guest], host, true));
  for (const field of Object.keys(guest)) {
    assert.notEqual(code, await rosterCode('room', [host, { ...guest, [field]: 'changed' }, pins[2]], host, true));
  }
});

test('missing self, changed self, duplicated or mismatched identities and role swaps stop verification', async () => {
  await assert.rejects(rosterCode('room', pins, guest, true));
  await assert.rejects(rosterCode('room', pins, host, false));
  await assert.rejects(rosterCode('room', pins, pin(3), false));
  await assert.rejects(rosterCode('room', pins, { ...guest, alias: 'another' }, false));
  for (const field of ['identity', 'key', 'package']) {
    await assert.rejects(rosterCode('room', [host, { ...guest, [field]: host[field] }], host, true));
  }
});
