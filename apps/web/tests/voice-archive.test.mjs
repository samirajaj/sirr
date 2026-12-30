import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { archivedVoice } from '../components/voice-archive.ts';
import { voiceTransfer } from '../components/voice-transfer.ts';

const scope = { account: randomUUID(), device: randomUUID(), room: randomUUID(), sequence: '1', attachment: randomUUID() };
const never = async () => assert.fail('Unexpected attempt to decrypt');

test('invalid voice scope, cancelled reads and invalid byte budgets stop before using storage', async () => {
  for (const key of Object.keys(scope)) {
    assert.throws(() => archivedVoice({ ...scope, [key]: '' }, never), /INVALID_ARCHIVE/);
  }
  const load = archivedVoice(scope, never);
  const bytes = new Uint8Array(24);
  await assert.rejects(load(bytes, 'envelope', AbortSignal.abort()), { name: 'AbortError' });
  for (const [wire, metadata] of [[bytes, ''], [bytes, 'x'.repeat(22001)], [new Uint8Array(0), 'x'],
    [new Uint8Array(5000001), 'x']]) {
    await assert.rejects(load(wire, metadata, new AbortController().signal), /INVALID_ARCHIVE/);
  }
});

test('each play must pass server authorization even with an archive', async t => {
  const authorize = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  const read = t.mock.fn(archivedVoice(scope, never));
  const transfer = voiceTransfer(scope.room, 'csrf', never, read);
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await transfer.load(scope.attachment, 'metadata', new AbortController().signal), { error: 'denied' });
  }
  assert.equal(authorize.mock.callCount(), 2);
  assert.equal(read.mock.callCount(), 0);
});
