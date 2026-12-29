import { RoomError, TemporaryRooms } from './rooms.js';

export interface RelayPeer {
  queuedFrames(): number;
  queuedBytes(): number;
  offer(frame: Uint8Array): boolean;
  close(): void;
}

type Member = { peer: RelayPeer; nextWindow: number; sent: number };
type Admission = (roomId: string, peer: RelayPeer) => boolean;

// The adapter must authenticate the connection and current roster independently
// of the invitation. This relay never stores frames or provides a replay API.
export class TemporaryRelay {
  readonly #members = new Map<string, Map<RelayPeer, Member>>();

  constructor(
    private readonly rooms: TemporaryRooms,
    private readonly admitted: Admission,
    private readonly now = () => performance.now(),
  ) {}

  join(id: string, invitation: string, peer: RelayPeer) {
    this.rooms.requestJoin(id, invitation);
    if (!this.admitted(id, peer)) throw new RoomError('DENIED');
    const members = this.#members.get(id) ?? new Map<RelayPeer, Member>();
    if (members.has(peer)) throw new RoomError('DENIED');
    if (members.size >= 8 || (!members.size && this.#members.size >= 50)) throw new RoomError('LIMITED');
    this.rooms.assertActive(id);
    members.set(peer, { peer, nextWindow: this.now() + 1000, sent: 0 });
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
      for (const peer of this.#members.get(id)?.keys() ?? []) this.leave(id, peer);
      throw error;
    }
  }

  sweep() {
    this.rooms.sweep();
    for (const id of this.#members.keys()) {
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
    for (const target of members.keys()) {
      if (target === peer) continue;
      this.#active(id);
      try {
        if (!this.admitted(id, target) || target.queuedFrames() >= 32 ||
            target.queuedBytes() + frame.byteLength > 262_144 || !target.offer(frame)) {
          this.leave(id, target);
        }
      } catch {
        this.leave(id, target);
      }
    }
  }
}
