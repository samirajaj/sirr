import assert from 'node:assert/strict';
import test from 'node:test';
import { listenForCreation } from '../src/temporary/http.js';
import { TemporaryRooms } from '../src/temporary/rooms.js';

test('creation over HTTP requires a single-use grant and a separate owner proof', async t => {
  let sent = '';
  let now = Date.now();
  const rooms = new TemporaryRooms(async (_, code) => { sent = code; }, () => now);
  const { server, origin } = await listenForCreation(rooms);
  t.after(() => server.close());
  const post = async (path: string, input: unknown, status: number, source = origin) => {
    const response = await fetch(origin + '/api/v1/' + path, {
      method: 'POST', headers: { Origin: source, 'Content-Type': 'application/json' },
      body: typeof input === 'string' ? input : JSON.stringify(input),
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return status === 204 ? {} : await response.json();
  };
  const send = 'verification/challenges';
  const mailbox = 'test@example.invalid';
  await post(send, { mailbox }, 403, 'http://other.invalid');
  await post(send, { mailbox, source: 'other' }, 400);
  await post(send, { mailbox: 'other@test.invalid,test@example.invalid' }, 400);
  await post(send, '{"mailbox":"x@y.invalid","mailbox":"z@y.invalid"}', 400);
  await post(send, { mailbox: 'a'.repeat(2100) }, 400);
  assert.equal(sent, '');
  const { challenge } = await post(send, { mailbox }, 201);
  await post('rooms', { grant: challenge, minutes: 5 }, 403);
  const { grant } = await post('verification/grants', { challenge, code: sent }, 201);
  await post('verification/grants', { challenge, code: sent }, 403);
  const result = await post('rooms', { grant, minutes: 5 }, 201);
  assert.equal(Date.parse(result.deadline), now + 300_000);
  await post('rooms', { grant, minutes: 5 }, 403);
  const end = 'rooms/' + result.id + '/end';
  assert.deepEqual(await post(end, { owner: result.invitation }, 403), { code: 'DENIED' });
  now += 60_000;
  assert.equal(rooms.requestJoin(result.id, result.invitation), Date.parse(result.deadline));
  await post(end, { owner: result.owner }, 204);
  await post(end, { owner: result.owner }, 410);
});
