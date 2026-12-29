import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { TemporaryRooms } from '../../apps/server/dist/temporary/rooms.js';
import { listenForRooms } from '../../apps/server/dist/temporary/sockets.js';
import { loopbackTls } from './loopback-tls.mjs';
import { withConversations } from '../docker/conversations.mjs';

const WebSocket = createRequire(new URL('../../apps/server/package.json', import.meta.url))('ws');
const next = (socket, event) => once(socket, event, { signal: AbortSignal.timeout(5000) });
function report(values) {
  values.sort((a, b) => a - b);
  const at = p => Number(values[Math.ceil(values.length * p) - 1].toFixed(2));
  return { count: values.length, p50: at(.5), p95: at(.95), p99: at(.99) };
}

// A small local integration profile. The driver and services share a process.
// Opaque random frames isolate transport from encryption and media capture.
async function measureRelay() {
  const { cert, key } = loopbackTls();
  let code;
  const rooms = new TemporaryRooms(async (_, otp) => { code = otp; });
  const gateway = await listenForRooms(rooms, { cert, key });
  const joined = [];
  const latencies = [];
  try {
    for (let i = 0; i < 6; i++) {
      const challenge = await rooms.challenge('source' + i, 'room' + i + '@example.invalid');
      const room = rooms.create('source' + i, rooms.verify(challenge, code), 5);
      const join = async permitted => {
        const socket = new WebSocket(gateway.origin.replace('https:', 'wss:') + '/api/v1/rooms/live',
          'sirr.v1', { origin: gateway.origin, ca: cert, perMessageDeflate: false });
        await next(socket, 'open');
        socket.send([room.id, room.invitation, gateway.issueAdmission(room.id, () => true)].join('.'));
        if (permitted) assert.equal(String((await next(socket, 'message'))[0]), 'joined');
        else await next(socket, 'close');
        return socket;
      };
      joined.push(await Promise.all(Array.from({ length: 8 }, () => join(true))));
      await join(false);
      if (i % 2 === 1) await wait(1100);
    }
    for (let round = 0; round < 10; round++) {
      await Promise.all(joined.map(async ([sender, ...others]) => {
        const payload = randomBytes(1024);
        const received = others.map(async socket => {
          const [frame] = await next(socket, 'message');
          assert.ok(frame.equals(payload));
          latencies.push(performance.now() - start);
        });
        const start = performance.now();
        sender.send(payload);
        await Promise.all(received);
      }));
      await wait(125);
    }
    assert.equal(latencies.length, 420);
    console.log('WSS delivery ms', report(latencies));
  } finally {
    for (const socket of joined.flat()) socket.terminate();
    await gateway.close();
  }
}

async function measureDatabase() {
  await withConversations(async ({ admin, pool, sessions, request }) => {
    const members = [];
    for (let i = 0; i < 100; i++) {
      const { rows: [actor] } = await pool.query(
        'INSERT INTO managed.accounts(login,is_admin,enabled,administrator_id,conversation_id) ' +
        'VALUES ($1,false,true,$2,gen_random_uuid()) RETURNING id,conversation_id', ['load' + i, admin.id]);
      const { rows: [device] } = await pool.query(
        'INSERT INTO managed.devices(account_id,authorized) VALUES ($1,true) RETURNING id', [actor.id]);
      const room = actor.conversation_id;
      await pool.query('SELECT managed.enroll_future($1,1,$2,$3)', [actor.id, device.id, room]);
      const { cookie, csrf } = sessions.issue({ accountId: actor.id, generation: 1n, deviceId: device.id });
      members.push({ room, cookie: cookie.split(';')[0], csrf });
    }
    const latencies = [];
    for (let i = 0; i < 100; i += 10) {
      await Promise.all(members.slice(i, i + 10).map(async actor => {
        const body = randomBytes(1024);
        const start = performance.now();
        const response = await request(actor, 'conversations/' + actor.room + '/messages', {
          method: 'POST', body, headers: { 'Idempotency-Key': randomUUID(), 'Content-Type': 'application/octet-stream' },
        });
        assert.equal(response.status, 201);
        assert.equal((await response.json()).sequence, '1');
        latencies.push(performance.now() - start);
      }));
    }
    assert.equal((await pool.query('SELECT count(*) FROM managed.messages')).rows[0].count, '100');
    assert.equal((await pool.query('SELECT count(*) FROM managed.outbox')).rows[0].count, '100');
    console.log('Commit ms', report(latencies));
  });
}

for (let run = 1; run <= 3; run++) {
  console.log('Run', run);
  await measureRelay();
  await measureDatabase();
  console.log('Driver and listener lifetime peak RSS KiB', process.resourceUsage().maxRSS);
}
