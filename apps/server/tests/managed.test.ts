import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { requireAccess, type ManagedAccessStore } from '../src/managed/access.js';

test('no connection-level authorization cache or fallback from missing attachment to history', async () => {
  const session = { accountId: randomUUID(), deviceId: randomUUID(), generation: 1n };
  const conversationId = randomUUID();
  const attachmentId = randomUUID();
  let generation = 1n;
  const store: ManagedAccessStore = {
    async canAccess(s, c, a) {
      return s === session && s.generation === generation && c === conversationId &&
        (a === undefined || a === attachmentId);
    },
  };
  for (const kind of ['history', 'subscribe', 'delivery', 'send'] as const) {
    await requireAccess(store, session, { kind, conversationId });
    await assert.rejects(requireAccess(store, session, { kind, conversationId: randomUUID() }), /NOT_FOUND/);
    await assert.rejects(requireAccess(store, null, { kind, conversationId }), /AUTH_REQUIRED/);
  }
  await requireAccess(store, session, { kind: 'attachment', conversationId, attachmentId });
  for (const file of ['', 'invalid', randomUUID()]) {
    await assert.rejects(requireAccess(store, session, { kind: 'attachment', conversationId, attachmentId: file }), /NOT_FOUND/);
  }
  generation++;
  await assert.rejects(requireAccess(store, session, { kind: 'delivery', conversationId }), /NOT_FOUND/);
});
