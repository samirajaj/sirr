import { RoomError, TemporaryRooms } from './rooms.js';

export interface RelayPeer {
  queuedFrames(): number;
  queuedBytes(): number;
  offer(frame: Uint8Array): boolean;
  close(): void;
}

type Member = { nextWindow: number; sent: number };
type Admission = (roomId: string, peer: RelayPeer) => boolean;

// The adapter must authenticate the connection and current roster independently
// of the invitation. This relay never stores frames or provides a replay API.
export class TemporaryRelay {
  readonly #members = new Map<string, Map<RelayPeer, Member>>();
  readonly #joins = new Map<string, { until: number; count: number }>();

  constructor(
    private readonly rooms: TemporaryRooms,
    private readonly admitted: Admission,
    private readonly now = () => performance.now(),
  ) {}

  join(id: string, invitation: string, peer: RelayPeer) {
    this.rooms.requestJoin(id, invitation);
    const now = this.now();
    let budget = this.#joins.get(id);
    if (!budget || now >= budget.until) {
      if (!budget && this.#joins.size >= 50) this.sweep();
      budget = { until: now + 1000, count: 0 };
      this.#joins.set(id, budget);
    }
    if (++budget.count > 16) throw new RoomError('LIMITED');
    if (!this.admitted(id, peer)) throw new RoomError('DENIED');
    const members = this.#members.get(id) ?? new Map<RelayPeer, Member>();
    if (members.has(peer)) throw new RoomError('DENIED');
    if (members.size >= 8 || (!members.size && this.#members.size >= 50)) throw new RoomError('LIMITED');
    this.rooms.assertActive(id);
    members.set(peer, { nextWindow: this.now() + 1000, sent: 0 });
    this.#members.set(id, members);
  }

  leave(id: string, peer: RelayPeer) {
    const members = this.#members.get(id);
    if (!members?.delete(peer)) return;
    if (!members.size) this.#members.delete(id);
    try { peer.close(); } catch { /* The transport may already be closed. */ }
  }

  #active(id: string) {
    try {
      this.rooms.assertActive(id);
    } catch (error) {
      this.#joins.delete(id);
      for (const peer of this.#members.get(id)?.keys() ?? []) this.leave(id, peer);
      throw error;
    }
  }

  sweep() {
    this.rooms.sweep();
    for (const id of this.#joins.keys()) {
      try { this.#active(id); } catch (error) {
        if (!(error instanceof RoomError && error.code === 'ENDED')) throw error;
      }
    }
  }

  forward(id: string, peer: RelayPeer, frame: Uint8Array) {
    this.#active(id);
    const members = this.#members.get(id);
    const member = members?.get(peer);
    if (!members || !member || !this.admitted(id, peer)) throw new RoomError('DENIED');
    if (!frame.byteLength || frame.byteLength > 16_384) throw new RoomError('INVALID');
    const now = this.now();
    if (now >= member.nextWindow) {
      member.sent = 0;
      member.nextWindow = now + 1000;
    }
    if (++member.sent > 10) throw new RoomError('LIMITED');
    for (const [target, membership] of [...members]) {
      if (target === peer) continue;
      this.#active(id);
      if (members.get(peer) !== member || !this.admitted(id, peer)) throw new RoomError('DENIED');
      if (members.get(target) !== membership) continue;
      try {
        if (!this.admitted(id, target) || target.queuedFrames() >= 32 ||
            target.queuedBytes() + frame.byteLength > 262_144) {
          this.leave(id, target);
          continue;
        }
      } catch {
        this.leave(id, target);
        continue;
      }
      // Transport callbacks may have closed a peer or changed the roster.
      // Check both approvals again at the point of delivery.
      if (members.get(peer) !== member || !this.admitted(id, peer)) throw new RoomError('DENIED');
      if (members.get(target) !== membership) continue;
      try {
        if (!this.admitted(id, target)) {
          this.leave(id, target);
          continue;
        }
      } catch {
        this.leave(id, target);
        continue;
      }
      this.#active(id);
      if (members.get(peer) !== member) throw new RoomError('DENIED');
      if (members.get(target) !== membership) continue;
      try {
        if (!target.offer(frame)) this.leave(id, target);
      } catch { this.leave(id, target); }
    }
  }
}
