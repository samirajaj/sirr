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

test('a constrained profile limits storage with or without a declared length', async t => {
  const limit = 1_000_000;
  const unknown = n => new Response(new Uint8Array(n));
  const buffer = await readBounded(unknown(17), signal(), limit);
  assert.equal(buffer.byteLength, 17);
  assert.equal(buffer.buffer.byteLength, limit);
  assert.equal((await readBounded(unknown(limit), signal(), limit)).byteLength, limit);
  await assert.rejects(readBounded(unknown(limit + 1), signal(), limit), /INVALID_SIZE/);
  for (const length of ['1000001', '1e3', '1.5', '-1']) {
    const response = new Response(new Uint8Array(1), { headers: { 'content-length': length } });
    await assert.rejects(readBounded(response, signal(), limit), /INVALID_SIZE/);
  }
  for (const invalid of [0, NaN, Infinity, 4.5, 5_000_001]) {
    assert.throws(() => voiceTransfer(randomUUID(), '', null, null, invalid), /INVALID_SIZE/);
  }
  const open = t.mock.fn();
  t.mock.method(globalThis, 'fetch', async () => unknown(limit + 1));
  const transfer = voiceTransfer(randomUUID(), '', async () => ({
    object: new Uint8Array(limit + 1), envelope: new Uint8Array(1),
  }), open, limit);
  assert.equal(await transfer.sendEncrypted(new Blob(['a']), signal()), 'quota');
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await transfer.load(randomUUID(), '', signal()), { error: 'failed' });
  assert.equal(open.mock.callCount(), 0);
});

test('abort releases a stalled reader without returning partial data', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const stream = new ReadableStream({
    start(source) { source.enqueue(new Uint8Array(2)); },
    cancel() { cancelled = true; },
  });
  const read = readBounded(new Response(stream), controller.signal, 10);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(read, { name: 'AbortError' });
  assert.equal(cancelled, true);
  assert.equal(stream.locked, false);
});

const prepared = () => ({ object: new Uint8Array(5), envelope: new Uint8Array(1) });

test('cancel during encryption never stages a recording', async t => {
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async () => assert.fail());
  const transfer = voiceTransfer(randomUUID(), '', async () => {
    controller.abort();
    return prepared();
  }, null);
  await assert.rejects(transfer.sendEncrypted(new Blob(['voice']), controller.signal), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 0);
});

test('cancel during an upload response releases the late reservation without publishing', async t => {
  const controller = new AbortController();
  const room = randomUUID(), id = randomUUID();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    requests.push([init.method, path]);
    if (init.method === 'DELETE') return Response.json({});
    return { ok: true, status: 201, async json() {
      controller.abort();
      return { attachmentId: id };
    } };
  });
  const transfer = voiceTransfer(room, '', async () => prepared(), null);
  await assert.rejects(transfer.sendEncrypted(new Blob(['voice']), controller.signal), { name: 'AbortError' });
  const uploads = '/api/v1/conversations/' + room + '/uploads';
  assert.deepEqual(requests, [['POST', uploads], ['DELETE', uploads + '/' + id]]);
});

test('a retry reuses the receipt and an old signal cannot release the current upload', async t => {
  const first = new AbortController(), second = new AbortController();
  const blob = new Blob(['voice']);
  const commands = [];
  let staged = 0, deleted = 0;
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    if (init.method === 'DELETE') { deleted++; return Response.json({}); }
    if (path.endsWith('/uploads')) { staged++; return Response.json({ attachmentId: randomUUID() }); }
    commands.push(init.headers['Idempotency-Key']);
    if (commands.length === 1) throw new Error('AMBIGUOUS');
    first.abort();
    return Response.json({ commandId: commands[0] });
  });
  const seal = t.mock.fn(async () => prepared());
  const transfer = voiceTransfer(randomUUID(), '', seal, null);
  await assert.rejects(transfer.sendEncrypted(blob, first.signal), /AMBIGUOUS/);
  assert.equal(await transfer.sendEncrypted(blob, second.signal), 'sent');
  second.abort();
  assert.equal(staged, 1);
  assert.equal(deleted, 0);
  assert.equal(seal.mock.callCount(), 1);
  assert.equal(commands.length, 2);
  assert.equal(commands[0], commands[1]);
});
