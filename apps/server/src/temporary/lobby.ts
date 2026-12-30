import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { TemporaryRooms, RoomError } from './rooms.js';
import { TemporaryRelay, type RelayPeer } from './relay.js';

type Phase = 'waiting' | 'compare' | 'creating' | 'opening' | 'live';
type Member = RelayPeer & {
  id: string;
  publish: (message: object) => void;
  ready: boolean;
  pin: { identity: string; key: string; package: string; alias: string };
};
type Group = { room: string; host: Member; members: Set<Member>; phase: Phase; until: number; revision: number };

const deny = (): never => { throw new RoomError('DENIED'); };
function base64(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value || value.length > limit ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value) || Buffer.from(value, 'base64').toString('base64') !== value) return deny();
  return value;
}

// A cohort is immutable once comparison starts. Losing a member invalidates
// the whole cohort. A fresh request must use fresh client keys.
export class RoomLobby {
  readonly #groups = new Map<string, Group>();
  readonly #relay: TemporaryRelay;
  constructor(private readonly rooms: TemporaryRooms) {
    this.#relay = new TemporaryRelay(rooms, (room, peer) =>
      this.#groups.get(room)?.members.has(peer as Member) === true);
  }

  #drop(group: Group) {
    if (this.#groups.get(group.room) !== group) return;
    this.#groups.delete(group.room);
    for (const member of group.members) this.#relay.leave(group.room, member);
    group.members.clear();
  }

  sweep() {
    for (const group of this.#groups.values()) {
      try {
        this.rooms.assertActive(group.room);
        if (group.phase !== 'live' && performance.now() >= group.until) this.#drop(group);
      } catch { this.#drop(group); }
    }
    this.#relay.sweep();
  }

  #waiting(group: Group) {
    group.revision++;
    for (const member of group.members) member.publish({
      op: 'waiting', revision: group.revision, count: group.members.size,
      requests: member === group.host ? [...group.members].slice(1).map(m => ({ id: m.id, alias: m.pin.alias })) : [],
    });
  }

  #leave(group: Group, member: Member) {
    if (!group.members.has(member)) return;
    if (member === group.host || group.phase !== 'waiting') return this.#drop(group);
    group.members.delete(member);
    this.#relay.leave(group.room, member);
    this.#waiting(group);
  }

  #enter(data: Record<string, unknown>, peer: Member) {
    const { room, invitation, owner, identity, key, alias } = data;
    if (typeof room !== 'string' || typeof invitation !== 'string' ||
        typeof alias !== 'string' || alias.length > 32 || /[\p{Cc}\p{Cf}]/u.test(alias)) return deny();
    const deadline = this.rooms.requestJoin(room, invitation);
    peer.pin = { identity: base64(identity, 64), key: base64(key, 128), package: base64(data.package, 2048), alias };
    let group = this.#groups.get(room);
    if (owner !== undefined) {
      if (group || typeof owner !== 'string') return deny();
      this.rooms.assertOwner(room, owner);
      group = { room, host: peer, members: new Set(), phase: 'waiting', until: performance.now() + 300_000, revision: 0 };
      this.#groups.set(room, group);
    }
    if (!group || group.phase !== 'waiting' || group.members.size >= 8 ||
        [...group.members].some(m => m.pin.identity === identity || m.pin.key === key || m.pin.package === peer.pin.package)) return deny();
    group.members.add(peer);
    try {
      this.#relay.join(room, invitation, peer);
    } catch (error) {
      group.members.delete(peer);
      if (!group.members.size) this.#groups.delete(room);
      throw error;
    }
    peer.publish({ op: 'entered', deadline });
    this.#waiting(group);
    return group;
  }

  #control(group: Group, peer: Member, data: Record<string, unknown>) {
    const host = group.host === peer;
    const peers = [...group.members];
    if (group.phase === 'waiting' && host && data.revision === group.revision) {
      if (data.op === 'reject') {
        const guest = peers.slice(1).find(m => m.id === data.id);
        if (!guest) return deny();
        return this.#leave(group, guest);
      }
      if (data.op !== 'lock' || peers.length < 2) return deny();
      group.phase = 'compare';
      group.until = performance.now() + 120_000;
      const roster = peers.map(m => m.pin);
      for (const target of peers) target.publish({ op: 'compare', roster });
    } else if (group.phase === 'compare' && data.op === 'confirm' && !peer.ready) {
      peer.ready = true;
      if (peers.every(m => m.ready)) {
        group.phase = 'creating';
        group.host.publish({ op: 'create' });
      }
    } else if (group.phase === 'creating' && host && data.op === 'welcome') {
      const welcome = base64(data.welcome, 38_000);
      group.phase = 'opening';
      for (const target of peers.slice(1)) {
        target.ready = false;
        target.publish({ op: 'welcome', welcome });
      }
    } else if (group.phase === 'opening' && data.op === 'opened' && !peer.ready && !host) {
      peer.ready = true;
      if (peers.every(m => m.ready)) {
        group.phase = 'live';
        for (const target of peers) target.publish({ op: 'live' });
      }
    } else return deny();
  }

  connect(socket: WebSocket) {
    let group: Group | undefined;
    let queued = 0;
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (group) this.#leave(group, member);
      socket.terminate();
    };
    const timer = setTimeout(finish, 5000).unref();
    const member: Member = {
      id: randomUUID(), ready: false, pin: { identity: '', key: '', package: '', alias: '' },
      queuedBytes: () => socket.bufferedAmount, queuedFrames: () => queued,
      close: () => socket.terminate(),
      publish(message) {
        const text = JSON.stringify(message);
        if (socket.readyState !== socket.OPEN || queued >= 32 ||
            socket.bufferedAmount + Buffer.byteLength(text) > 262_144) return socket.terminate();
        queued++;
        socket.send(text, error => { queued--; if (error) finish(); });
      },
      offer(frame) {
        if (socket.readyState !== socket.OPEN) return false;
        queued++;
        socket.send(frame, { binary: true }, error => { queued--; if (error) finish(); });
        return true;
      },
    };
    socket.on('error', finish);
    socket.once('close', finish);
    socket.on('message', (frame, binary) => {
      if (closed) return;
      try {
        if (!Buffer.isBuffer(frame)) return deny();
        if (group) {
          this.rooms.assertActive(group.room);
          if (!group.members.has(member) || (group.phase !== 'live' && performance.now() >= group.until)) return deny();
        }
        if (binary) {
          if (group?.phase !== 'live') return deny();
          return this.#relay.forward(group.room, member, frame);
        }
        const text = frame.toString('utf8');
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || JSON.stringify(data) !== text) return deny();
        if (!group) {
          if (data.op !== 'enter') return deny();
          group = this.#enter(data, member);
          clearTimeout(timer);
        } else this.#control(group, member, data);
      } catch { finish(); }
    });
  }
}
