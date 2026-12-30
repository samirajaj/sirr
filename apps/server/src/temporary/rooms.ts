import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const minute = 60_000;
const token = () => randomBytes(32).toString('base64url');
type Challenge = { tag: string; code: Buffer; expires: number; attempts: number; sent: boolean };
type Grant = { tag: string; expires: number; retries: number };
type Room = { invite: Buffer; owner: Buffer; deadline: number };
type Bucket = { count: number; expires: number };
type Delivery = (mailbox: string, code: string, signal: AbortSignal) => Promise<void>;

export class RoomError extends Error {
  constructor(readonly code: 'INVALID' | 'DENIED' | 'ENDED' | 'LIMITED' | 'UNAVAILABLE') {
    super(code);
  }
}

// Single-process allocation boundary. Group admission is a separate operation.
export class TemporaryRooms {
  readonly #key = randomBytes(32);
  readonly #challenges = new Map<string, Challenge>();
  readonly #grants = new Map<string, Grant>();
  readonly #rooms = new Map<string, Room>();
  #sending = 0;
  readonly #buckets = new Map<string, Bucket>();

  constructor(private readonly deliver: Delivery, private readonly now = () => performance.timeOrigin + performance.now()) {}

  #digest(purpose: string, value: string) {
    return createHmac('sha256', this.#key).update(purpose).update('\0').update(value).digest();
  }

  sweep() {
    const now = this.now();
    for (const [id, item] of this.#challenges) if (now >= item.expires) this.#challenges.delete(id);
    for (const [id, item] of this.#grants) if (now >= item.expires) this.#grants.delete(id);
    for (const [id, item] of this.#rooms) if (now >= item.deadline) this.#rooms.delete(id);
    for (const [id, item] of this.#buckets) if (now >= item.expires) this.#buckets.delete(id);
  }

  #budget(label: string, subject: string, limit: number, window: number) {
    const key = this.#digest(label, subject).toString('hex');
    const existing = this.#buckets.get(key);
    if (existing && existing.count >= limit) throw new RoomError('LIMITED');
    if (!existing && this.#buckets.size >= 4096) throw new RoomError('LIMITED');
    const bucket = existing ?? { count: 0, expires: (Math.floor(this.now() / window) + 1) * window };
    this.#buckets.set(key, bucket);
    return bucket;
  }

  async challenge(source: string, mailbox: string) {
    if (!source || source.length > 128 || mailbox.length > 254 ||
        !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(mailbox)) {
      throw new RoomError('INVALID');
    }
    this.sweep();
    if (this.#challenges.size >= 256 || this.#sending >= 16) throw new RoomError('LIMITED');
    const tag = this.#digest('mailbox', mailbox.toLowerCase()).toString('hex');
    this.#budget('send-source', source, 12, 60 * minute).count++;
    this.#budget('send-address', tag, 5, 60 * minute).count++;
    for (const [id, challenge] of this.#challenges) if (challenge.tag === tag) this.#challenges.delete(id);

    const id = token();
    const code = randomInt(100_000_000).toString().padStart(8, '0');
    const challenge: Challenge = {
      tag, code: this.#digest(id, code), expires: this.now() + 5 * minute, attempts: 5, sent: false,
    };
    this.#challenges.set(id, challenge);
    const signal = AbortSignal.timeout(30_000);
    this.#sending++;
    try {
      await this.deliver(mailbox, code, signal);
      signal.throwIfAborted();
    } catch {
      this.#challenges.delete(id);
      throw new RoomError('UNAVAILABLE');
    } finally {
      this.#sending--;
    }
    if (this.#challenges.get(id) !== challenge || this.now() >= challenge.expires) throw new RoomError('DENIED');
    challenge.sent = true;
    return id;
  }

  verify(id: string, code: string) {
    this.sweep();
    const challenge = this.#challenges.get(id);
    if (!challenge?.sent) throw new RoomError('DENIED');
    if (!/^\d{8}$/.test(code) || !timingSafeEqual(challenge.code, this.#digest(id, code))) {
      if (--challenge.attempts <= 0) this.#challenges.delete(id);
      throw new RoomError('DENIED');
    }
    if (this.#grants.size >= 256) throw new RoomError('LIMITED');
    this.#challenges.delete(id);
    const grant = token();
    this.#grants.set(this.#digest('grant', grant).toString('hex'), {
      tag: challenge.tag, expires: this.now() + 2 * minute, retries: 1,
    });
    return grant;
  }

  create(source: string, grant: string, minutes = 60) {
    if (!source || source.length > 128 || grant.length !== 43) throw new RoomError('DENIED');
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) throw new RoomError('INVALID');
    this.sweep();
    const key = this.#digest('grant', grant).toString('hex');
    const pending = this.#grants.get(key);
    if (!pending) throw new RoomError('DENIED');
    const ip = this.#budget('create-source', source, 3, 60 * minute);
    const address = this.#budget('create-mailbox', pending.tag, 5, 1440 * minute);
    if (this.#rooms.size >= 50) {
      if (pending.retries-- === 0) this.#grants.delete(key);
      throw new RoomError('LIMITED');
    }
    // No awaits between consumption, charging the counters and publishing the room.
    const id = token();
    const invitation = token();
    const owner = token();
    const now = this.now();
    if (now >= pending.expires) throw new RoomError('DENIED');
    this.#grants.delete(key);
    ip.count++;
    address.count++;
    this.#rooms.set(id, {
      invite: this.#digest('invite', invitation), owner: this.#digest('owner', owner),
      deadline: now + minutes * minute,
    });
    return { id, invitation, owner, lifetimeMs: minutes * minute, deadline: new Date(now + minutes * minute).toISOString() };
  }

  assertActive(id: string) {
    const room = this.#rooms.get(id);
    if (!room || this.now() >= room.deadline) {
      this.#rooms.delete(id);
      throw new RoomError('ENDED');
    }
    return room.deadline;
  }

  // A successful check only permits requesting protocol admission.
  requestJoin(id: string, invitation: string) {
    const deadline = this.assertActive(id);
    if (invitation.length !== 43 || !timingSafeEqual(this.#rooms.get(id)!.invite, this.#digest('invite', invitation))) {
      throw new RoomError('DENIED');
    }
    return deadline;
  }

  assertOwner(id: string, owner: string) {
    this.assertActive(id);
    if (owner.length !== 43 || !timingSafeEqual(this.#rooms.get(id)!.owner, this.#digest('owner', owner))) {
      throw new RoomError('DENIED');
    }
  }

  terminate(id: string, owner: string) {
    this.assertOwner(id, owner);
    this.#rooms.delete(id);
  }
}
