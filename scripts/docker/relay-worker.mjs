import { createInterface } from 'node:readline';
import { TemporaryRooms } from '/temporary/rooms.js';
import { TemporaryRelay } from '/temporary/relay.js';

let otp;
const rooms = new TemporaryRooms(async (_, code) => { otp = code; });
const approved = new Set();
const peers = new Map();
const relay = new TemporaryRelay(rooms, (room, peer) => peer.room === room && approved.has(peer));
const create = async n => {
  const id = await rooms.challenge(String(n), 'trial' + n + '@example.invalid');
  return rooms.create(String(n), rooms.verify(id, otp), 5);
};
let output = [];
function join(room, invitation, index, admitted) {
  const peer = {
    room, queuedBytes: () => 0, queuedFrames: () => 0,
    offer(frame) { output.push([index, frame]); return true; },
    close() { approved.delete(this); peers.delete(index); },
  };
  if (admitted) approved.add(peer);
  try { relay.join(room, invitation, peer); } catch (e) { approved.delete(peer); throw e; }
  peers.set(index, peer);
}

async function handle({ op, room, invitation, index, frame, owner }) {
  switch (op) {
    case 'create': return await create(0);
    case 'join': return join(room, invitation, index, index < 3);
    case 'send':
      relay.forward(room, peers.get(index), Buffer.from(frame, 'base64'));
      return output.map(([target, data]) => [target, data.toString('base64')]);
    case 'end':
      rooms.terminate(room, owner);
      relay.sweep();
      return peers.size;
    case 'load': {
      const latencies = [];
      const body = Buffer.alloc(1024);
      let deliveries = 0;
      for (let i = 1; i <= 50; i++) {
        const created = await create(i);
        for (let j = 0; j < 8; j++) join(created.id, created.invitation, 8 * i + j, true);
        const source = peers.get(8 * i);
        for (let j = 0; j < 10; j++) {
          const begin = performance.now();
          relay.forward(created.id, source, body);
          latencies.push(performance.now() - begin);
          deliveries += output.length;
          output = [];
        }
      }
      latencies.sort((a, b) => a - b);
      return { deliveries, peers: peers.size, p95ms: latencies[474], peakKiB: process.resourceUsage().maxRSS };
    }
    default: throw new Error('Unexpected operation');
  }
}

// The driver owns both ends of this synthetic IPC adapter.
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const result = await handle(JSON.parse(line));
    process.stdout.write(JSON.stringify({ result }) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: e.code ?? 'UNAVAILABLE' }) + '\n');
  } finally { output = []; }
}
