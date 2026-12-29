import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { prepareRestoredSessions, type HistoryGrant } from '../src/managed/recovery.js';
import { ManagedSessions } from '../src/managed/sessions.js';

const grant: HistoryGrant = {
  accountId: randomUUID(), deviceId: randomUUID(), generation: 1n,
  conversationId: randomUUID(), firstSequence: 7n,
};
const current = { revision: 17n, grants: [grant] };
const never = async () => assert.fail('Invalidated state before checking the recovery record');

test('a restored service refuses missing or stale independent records', async () => {
  for (const record of [null, { ...current, revision: 16n }, { ...current, revision: 18n }]) {
    await assert.rejects(prepareRestoredSessions([grant], record, 17n, never), /RECOVERY_BLOCKED/);
  }
  await assert.rejects(prepareRestoredSessions([], { ...current, revision: 0n }, 0n, never), /RECOVERY_BLOCKED/);
});

test('a restored grant cannot reinstate a revoked device or silently widen history', async () => {
  const changes = [
    { deviceId: randomUUID() }, { accountId: randomUUID() }, { conversationId: randomUUID() },
    { generation: 2n }, { firstSequence: 8n },
  ];
  for (const grants of [[], ...changes.map(change => [{ ...grant, ...change }])]) {
    await assert.rejects(prepareRestoredSessions([grant], { ...current, grants }, 17n, never), /RECOVERY_BLOCKED/);
  }
});

test('ambiguous, inconsistent and invalid grants block recovery on either side', async () => {
  for (const grants of [
    [grant, grant], [{ ...grant, deviceId: '' }], [{ ...grant, firstSequence: 0n }],
    [{ ...grant, generation: 2n ** 63n - 1n }],
    [grant, { ...grant, conversationId: randomUUID(), accountId: randomUUID() }],
    [grant, { ...grant, deviceId: randomUUID(), generation: 2n }],
  ]) {
    await assert.rejects(prepareRestoredSessions([], { ...current, grants }, 17n, never), /RECOVERY_BLOCKED/);
    await assert.rejects(prepareRestoredSessions(grants, current, 17n, never), /RECOVERY_BLOCKED/);
  }
});

test('only a successful invalidation returns an empty session store', async () => {
  const old = new ManagedSessions();
  const original = old.issue(grant);
  const handle = old.handle(original.cookie);
  const ticket = old.ticket(handle, 'origin', original.csrf);
  await assert.rejects(prepareRestoredSessions([grant], current, 17n, async () => {
    throw new Error('ROLLBACK');
  }), /ROLLBACK/);
  let invalidations = 0;
  const fresh = await prepareRestoredSessions([{ ...grant, firstSequence: 9n }], {
    ...current, grants: [grant, { ...grant, conversationId: randomUUID() }],
  }, 17n, async () => { invalidations++; });
  assert.equal(invalidations, 1);
  assert.throws(() => fresh.principal(fresh.handle(original.cookie)), /AUTH_REQUIRED/);
  assert.throws(() => fresh.connect(handle, 'origin', ticket), /AUTH_REQUIRED/);
});
