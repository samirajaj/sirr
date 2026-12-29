import type { VerifiedSession } from './access.js';
import { ManagedSessions } from './sessions.js';

// Only effective grants (enabled account, authorized device and enrolled
// conversation) belong here. The recovery operator must hold writes offline
// and obtain the current revision independently of the restored database.
export type HistoryGrant = VerifiedSession & Readonly<{
  conversationId: string;
  firstSequence: bigint;
}>;
export type RecoveryRecord = Readonly<{
  revision: bigint;
  grants: readonly HistoryGrant[];
}>;

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const max = 9_223_372_036_854_775_807n;
const positive = (n: bigint) => typeof n === 'bigint' && n > 0n && n <= max;
const refuse = (): never => { throw new Error('RECOVERY_BLOCKED'); };

function index(grants: readonly HistoryGrant[]) {
  const scopes = new Map<string, HistoryGrant>();
  const generations = new Map<string, bigint>();
  const devices = new Map<string, string>();
  if (!Array.isArray(grants)) refuse();
  for (const grant of grants) {
    if (!grant || ![grant.accountId, grant.deviceId, grant.conversationId]
      .every(id => typeof id === 'string' && uuid.test(id)) ||
      !positive(grant.generation) || grant.generation === max || !positive(grant.firstSequence)) refuse();
    const { accountId, deviceId, generation, conversationId } = grant;
    const key = deviceId + '/' + conversationId;
    if (scopes.has(key) || (generations.has(accountId) && generations.get(accountId) !== generation) ||
      (devices.has(deviceId) && devices.get(deviceId) !== accountId)) refuse();
    generations.set(accountId, generation);
    devices.set(deviceId, accountId);
    scopes.set(key, grant);
  }
  return scopes;
}

// Run before enabling a restored listener. An older snapshot may omit grants
// but must never expand them. Remediation happens offline, never by guessing
// from a cookie, an archive entry or a backup's own revocation record.
export async function prepareRestoredSessions(
  restored: readonly HistoryGrant[], current: RecoveryRecord | null, requiredRevision: bigint,
  invalidatePriorAccess: () => Promise<void>,
) {
  if (!current || !positive(requiredRevision) || current.revision !== requiredRevision) return refuse();
  const live = index(current.grants);
  for (const [key, grant] of index(restored)) {
    const allowed = live.get(key);
    if (!allowed || allowed.accountId !== grant.accountId || allowed.generation !== grant.generation ||
      grant.firstSequence < allowed.firstSequence) refuse();
  }
  // The caller must atomically advance account generations and clear pending
  // approvals and staged uploads before issuing any fresh credentials.
  await invalidatePriorAccess();
  return new ManagedSessions();
}
