import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { TemporaryRooms } from '../../apps/server/dist/temporary/rooms.js';
import { listenForRooms } from '../../apps/server/dist/temporary/sockets.js';
import { loopbackTls } from './loopback-tls.mjs';

// Fixed-size local exercise. There is deliberately no external host parameter.
const WebSocket = createRequire(new URL('../../apps/server/package.json', import.meta.url))('ws');
const next = (emitter, event, ms = 8000) => once(emitter, event, { signal: AbortSignal.timeout(ms) });
const roomCount = 50;
const participants = 8;
const samples = 10;
const peak = () => process.resourceUsage().maxRSS;

async function service() {
  let code;
  const rooms = new TemporaryRooms(async (_, otp) => { code = otp; });
  const tls = loopbackTls();
  const gateway = await listenForRooms(rooms, tls, undefined, 'capacity-trial');
  try {
    for (let i = 0; i < roomCount; i++) {
      const source = 'source' + i;
      const challenge = await rooms.challenge(source, 'load' + i + '@example.invalid');
      const room = rooms.create(source, rooms.verify(challenge, code), 5);
      const proofs = Array.from({ length: participants }, () =>
        [room.id, room.invitation, gateway.issueAdmission(room.id, () => true)].join('.'));
      const ack = next(process, 'message', 15_000);
      process.send({ origin: gateway.origin, ca: tls.cert, proofs });
      assert.equal((await ack)[0], i);
    }
    assert.equal((await next(process, 'message', 35_000))[0], 'complete');
    process.send({ serverPeakKiB: peak() });
  } finally { await gateway.close(); }
}

async function exercise() {
  const child = fork(new URL(import.meta.url), [], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exited = once(child, 'exit');
  const rooms = [];
  const sockets = [];
  let failed = false;
  try {
    let incoming = next(child, 'message', 45_000);
    let origin, ca;
    for (let i = 0; i < roomCount; i++) {
      const [batch] = await incoming;
      origin ??= batch.origin;
      ca ??= batch.ca;
      assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(batch.origin, origin);
      assert.equal(batch.ca, ca);
      assert.equal(batch.proofs.length, participants);
      const group = await Promise.all(batch.proofs.map(async proof => {
        const socket = new WebSocket(origin.replace('https:', 'wss:') + '/api/v1/rooms/live',
          'sirr.v1', { origin, ca, perMessageDeflate: false, handshakeTimeout: 5000 });
        sockets.push(socket);
        socket.on('error', () => { failed = true; });
        await next(socket, 'open');
        const joined = next(socket, 'message');
        socket.send(proof);
        assert.equal(String((await joined)[0]), 'joined');
        return socket;
      }));
      rooms.push(group);
      // Stay within the normal upgrade limit, including on fast hosts.
      await sleep(520);
      if (i + 1 < roomCount) incoming = next(child, 'message');
      child.send(i);
    }
    assert.equal(sockets.length, roomCount * participants);
    const latencies = [];
    for (let i = 0; i < samples; i++) {
      await Promise.all(rooms.map(async group => {
        const sender = group[i % group.length];
        const payload = randomBytes(1024);
        const receivers = group.filter(peer => peer !== sender).map(async peer => {
          const [frame, binary] = await next(peer, 'message');
          assert.ok(binary && frame.equals(payload));
          latencies.push(performance.now() - start);
        });
        const start = performance.now();
        sender.send(payload);
        await Promise.all(receivers);
      }));
      await sleep(250);
    }
    assert.equal(failed, false);
    assert.ok(sockets.every(s => s.readyState === WebSocket.OPEN));
    assert.equal(latencies.length, samples * roomCount * (participants - 1));
    latencies.sort((a, b) => a - b);
    const at = p => Number(latencies[Math.ceil(latencies.length * p) - 1].toFixed(2));
    const result = next(child, 'message');
    child.send('complete');
    const [stats] = await result;
    assert.equal((await exited)[0], 0);
    console.log(JSON.stringify({ rooms: rooms.length, sockets: sockets.length, deliveries: latencies.length,
      p50: at(.5), p95: at(.95), p99: at(.99), ...stats, driverPeakKiB: peak() }));
  } finally {
    for (const socket of sockets) socket.terminate();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
}

if (process.send) await service();
else await exercise();
