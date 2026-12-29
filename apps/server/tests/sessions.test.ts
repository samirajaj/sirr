import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ManagedSessions } from '../src/managed/sessions.js';

test('opaque sessions reject stale tickets, duplicate cookies and cross-session tokens', () => {
  let now = 0;
  const sessions = new ManagedSessions(() => now);
  const issue = () => sessions.issue({ accountId: randomUUID(), deviceId: randomUUID(), generation: 1n });
  const a = issue(), b = issue();
  const handle = sessions.handle(a.cookie);
  const other = sessions.handle(b.cookie);
  assert.equal(sessions.handle(a.cookie + '; ' + b.cookie), '');
  assert.throws(() => sessions.ticket(handle, 'origin', b.csrf), /DENIED/);
  const ticket = () => sessions.ticket(handle, 'origin', a.csrf);
  const first = ticket();
  assert.throws(() => sessions.connect(other, 'origin', first), /DENIED/);
  sessions.connect(handle, 'origin', first);
  assert.throws(() => sessions.connect(handle, 'origin', first), /DENIED/);
  assert.throws(() => sessions.connect(handle, 'other', ticket()), /DENIED/);
  const expired = ticket();
  now += 30_000;
  assert.throws(() => sessions.connect(handle, 'origin', expired), /DENIED/);
  sessions.revoke(other);
  assert.throws(() => sessions.principal(other), /AUTH_REQUIRED/);
  now = 900_000;
  assert.throws(() => sessions.principal(handle), /AUTH_REQUIRED/);
  const active = sessions.handle(issue().cookie);
  for (let i = 1; i < 48; i++) {
    now += 600_000;
    assert.ok(sessions.principal(active, true));
  }
  now += 600_000;
  assert.throws(() => sessions.principal(active), /AUTH_REQUIRED/);
});
