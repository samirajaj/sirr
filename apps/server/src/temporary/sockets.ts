import { randomBytes, createHash } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { listenForCreation, type LocalAssets } from './http.js';
import { RoomLobby } from './lobby.js';
import { TemporaryRelay, type RelayPeer } from './relay.js';
import { RoomError, TemporaryRooms } from './rooms.js';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
type Grant = { room: string; until: number; current: () => boolean };

// The verified roster adapter alone issues admissions. An invitation holder
// cannot request a ticket from this listener or select an identity on the wire.
export async function listenForRooms(rooms: TemporaryRooms, tls: { cert: string; key: string }, assets?: LocalAssets,
  profile: 'local' | 'capacity-trial' = 'local') {
  if (assets && profile !== 'local') throw new RoomError('INVALID');
  const lobby = assets ? new RoomLobby(rooms) : undefined;
  const grants = new Map<string, Grant>();
  const active = new Map<RelayPeer, Grant>();
  const relay = new TemporaryRelay(rooms, (room, peer) => {
    const proof = active.get(peer);
    return proof?.room === room && proof.current();
  });
  const sweep = () => {
    lobby?.sweep();
    relay.sweep();
    const now = performance.now();
    for (const [id, grant] of grants) {
      if (grant.until <= now) grants.delete(id);
      else {
        try { rooms.assertActive(grant.room); } catch { grants.delete(id); }
      }
    }
    for (const [peer, grant] of active) {
      try { if (grant.current()) continue; } catch { /* Fail closed on verification errors. */ }
      relay.leave(grant.room, peer);
    }
  };
  const { origin, server } = await listenForCreation(rooms, sweep, tls, assets);
  // Only the synthetic ticket driver opts in. Keep interactive rooms at 64.
  if (profile === 'capacity-trial') server.maxConnections = 400;
  const wss = new WebSocketServer({ noServer: true, maxPayload: lobby ? 40_960 : 16_384, perMessageDeflate: false });
  let attempts = 0;
  let reset = 0;
  server.on('upgrade', (req, connection, head) => {
    const now = performance.now();
    if (now >= reset) { reset = now + 1000; attempts = 0; }
    if (++attempts > 24 || req.url !== '/api/v1/rooms/live' || req.headers.origin !== origin ||
        'https://' + req.headers.host !== origin ||
        req.headers['sec-websocket-protocol'] !== (lobby ? 'sirr.lobby.v1' : 'sirr.v1')) {
      return connection.destroy();
    }
    wss.handleUpgrade(req, connection, head, socket => {
      if (lobby) return lobby.connect(socket);
      let queued = 0;
      const timer = setTimeout(() => socket.terminate(), 5000).unref();
      const peer: RelayPeer = {
        queuedFrames: () => queued,
        queuedBytes: () => socket.bufferedAmount,
        offer(frame) {
          if (socket.readyState !== socket.OPEN) return false;
          queued++;
          socket.send(frame, { binary: true }, error => {
            queued--;
            if (error) socket.terminate();
          });
          return true;
        },
        close() {
          active.delete(peer);
          socket.terminate();
        },
      };
      const leave = () => {
        clearTimeout(timer);
        const grant = active.get(peer);
        if (grant) relay.leave(grant.room, peer);
        active.delete(peer);
      };
      socket.once('close', leave);
      socket.on('error', () => socket.terminate());
      socket.on('message', (data, binary) => {
        try {
          const grant = active.get(peer);
          if (grant) {
            if (!binary || !Buffer.isBuffer(data)) throw new RoomError('INVALID');
            relay.forward(grant.room, peer, data);
            return;
          }
          if (binary || !Buffer.isBuffer(data) || data.length !== 131) throw new RoomError('DENIED');
          const [room, invite, ticket] = data.toString().split('.');
          if (!room || !invite || ticket?.length !== 43) throw new RoomError('DENIED');
          const key = digest(ticket);
          const proof = grants.get(key);
          grants.delete(key);
          if (!proof || proof.room !== room || performance.now() >= proof.until) throw new RoomError('DENIED');
          active.set(peer, proof);
          relay.join(room, invite, peer);
          clearTimeout(timer);
          socket.send('joined');
        } catch {
          leave();
          socket.terminate();
        }
      });
    });
  });
  const timer = setInterval(sweep, 1000).unref();
  return {
    origin,
    issueAdmission(room: string, current: () => boolean) {
      rooms.assertActive(room);
      if (!current()) throw new RoomError('DENIED');
      if (grants.size >= 128) throw new RoomError('LIMITED');
      const token = randomBytes(32).toString('base64url');
      grants.set(digest(token), { room, until: performance.now() + 30_000, current });
      return token;
    },
    async close() {
      clearInterval(timer);
      grants.clear();
      for (const socket of wss.clients) socket.terminate();
      wss.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}
