import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { VerifiedSession } from './access.js';

const digest = (value: string) => createHash('sha256').update(value).digest();
const random = () => randomBytes(32).toString('base64url');
type Entry = {
  principal: VerifiedSession;
  csrf: Buffer;
  absolute: number;
  idle: number;
  ticket?: { digest: Buffer; origin: string; until: number };
};

// Single-process sessions for already verified principals. No login or
// credential-reset endpoint can issue a session through this module.
export class ManagedSessions {
  readonly #entries = new Map<string, Entry>();
  constructor(private readonly now = () => performance.now()) {}

  issue(verified: VerifiedSession) {
    const now = this.now();
    for (const [key, value] of this.#entries) {
      if (now >= Math.min(value.idle, value.absolute)) this.#entries.delete(key);
    }
    if (this.#entries.size >= 512) throw new Error('LIMITED');
    const token = random();
    const csrf = random();
    this.#entries.set(digest(token).toString('hex'), {
      principal: Object.freeze({ ...verified }), csrf: digest(csrf),
      absolute: now + 8 * 3600_000, idle: now + 900_000,
    });
    return { cookie: '__Host-sirr=' + token + '; Path=/; Secure; HttpOnly; SameSite=Strict', csrf };
  }

  // Convert the cookie into an internal handle. Sockets retain no bearer value.
  handle(cookie: string | undefined) {
    const tokens = cookie?.split(';').map(s => s.trim()).filter(s => s.startsWith('__Host-sirr='));
    if (tokens?.length !== 1) return '';
    const token = /^__Host-sirr=([A-Za-z0-9_-]{43})$/.exec(tokens[0]!)?.[1];
    return token ? digest(token).toString('hex') : '';
  }

  #get(handle: string) {
    const entry = this.#entries.get(handle);
    if (!entry || this.now() >= Math.min(entry.idle, entry.absolute)) {
      this.revoke(handle);
      throw new Error('AUTH_REQUIRED');
    }
    return entry;
  }

  principal(handle: string, activity = false) {
    const entry = this.#get(handle);
    if (activity) entry.idle = this.now() + 900_000;
    return entry.principal;
  }

  revoke(handle: string) { this.#entries.delete(handle); }

  checkCsrf(handle: string, csrf: unknown) {
    const entry = this.#get(handle);
    if (typeof csrf !== 'string' || !timingSafeEqual(entry.csrf, digest(csrf))) throw new Error('DENIED');
  }

  ticket(handle: string, origin: string, csrf: unknown) {
    this.checkCsrf(handle, csrf);
    const token = random();
    this.#get(handle).ticket = { digest: digest(token), origin, until: this.now() + 30_000 };
    return token;
  }

  connect(handle: string, origin: string, token: string) {
    const entry = this.#get(handle);
    const ticket = entry.ticket;
    delete entry.ticket;
    if (!ticket || origin !== ticket.origin || this.now() >= ticket.until ||
        !timingSafeEqual(ticket.digest, digest(token))) throw new Error('DENIED');
  }
}
