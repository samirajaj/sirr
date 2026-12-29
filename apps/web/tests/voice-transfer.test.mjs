import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { readBounded, voiceTransfer } from '../components/voice-transfer.ts';

const signal = () => new AbortController().signal;

test('stream size enforcement with absent, truncated and inaccurate Content-Length', async () => {
  const response = (lengths, length) => new Response(new ReadableStream({
    start(controller) {
      for (const n of lengths) controller.enqueue(new Uint8Array(n));
      controller.close();
    },
  }), { headers: length === undefined ? {} : { 'content-length': String(length) } });
  for (const n of [4_999_999, 5_000_000]) {
    assert.equal((await readBounded(response([n - 1, 1]), signal())).length, n);
  }
  await assert.rejects(readBounded(response([5_000_000, 1]), signal()), /INVALID_SIZE/);
  await assert.rejects(readBounded(response([3], 2), signal()), /INVALID_SIZE/);
  await assert.rejects(readBounded(response([3], 4), signal()), /INCOMPLETE/);
  await assert.rejects(readBounded(response([3], 5_000_001), signal()), /INVALID_SIZE/);
  await assert.rejects(readBounded(response([]), signal()), /INCOMPLETE/);
});

test('overlapping loads and allocation failure never produce a playable recording', async t => {
  let finish;
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => { finish = resolve; }));
  const transfer = voiceTransfer(randomUUID(), '', async () => assert.fail(), async () => {
    throw new RangeError('Synthetic allocation failure');
  });
  const first = transfer.load(randomUUID(), '', signal());
  assert.deepEqual(await transfer.load(randomUUID(), '', signal()), { error: 'failed' });
  finish(new Response(new Uint8Array(1)));
  assert.deepEqual(await first, { error: 'failed' });
});
