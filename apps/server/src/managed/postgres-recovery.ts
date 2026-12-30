import type { Pool, PoolClient } from 'pg';
import { prepareRestoredSessions, type HistoryGrant, type RecoveryRecord } from './recovery.js';

// Compare the complete principal inventory, including disabled accounts and
// devices with no history. A later reactivation must not revive stale rights.
export type RestoreAuthority = RecoveryRecord & Readonly<{
  accounts: readonly string[];
  devices: readonly string[];
}>;

async function readPermissions(client: PoolClient, revision: bigint): Promise<RestoreAuthority> {
  const accounts = await client.query(`
    SELECT id, login, is_admin, enabled, generation, administrator_id, conversation_id
    FROM managed.accounts ORDER BY id`);
  const devices = await client.query('SELECT id, account_id, authorized FROM managed.devices ORDER BY id');
  const history = await client.query(`
    SELECT d.id, d.account_id, a.generation, h.conversation_id, h.first_sequence,
           d.authorized AND a.id IN (member.id, member.administrator_id) AS valid
    FROM managed.device_history h JOIN managed.devices d ON d.id=h.device_id
      JOIN managed.accounts a ON a.id=d.account_id
      JOIN managed.accounts member ON member.conversation_id=h.conversation_id
    ORDER BY d.id, h.conversation_id`);
  const grants = history.rows.map((row): HistoryGrant => {
    if (!row.valid) throw Error('RECOVERY_BLOCKED');
    return { accountId: row.account_id, deviceId: row.id, conversationId: row.conversation_id,
      generation: BigInt(row.generation), firstSequence: BigInt(row.first_sequence) };
  });
  return { revision, grants, accounts: accounts.rows.map(row => JSON.stringify(row)),
    devices: devices.rows.map(row => JSON.stringify(row)) };
}

async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const result = await action(client);
    const commit = await client.query('COMMIT');
    if (commit.command !== 'COMMIT') throw Error('RECOVERY_BLOCKED');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

// Source must remain offline and independent of the backup being checked.
// The operator supplies the current revision from outside both database copies.
export function readRestoreAuthority(source: Pool, revision: bigint) {
  return transaction(source, client => readPermissions(client, revision));
}

export function preparePostgresRestore(pool: Pool, authority: RestoreAuthority | null, revision: bigint) {
  return transaction(pool, async client => {
    if (!authority || authority.revision !== revision) throw Error('RECOVERY_BLOCKED');
    await client.query(`LOCK TABLE managed.accounts, managed.devices, managed.device_history,
      managed.history_requests, managed.objects IN ACCESS EXCLUSIVE MODE NOWAIT`);
    const snapshot = await readPermissions(client, revision);
    const same = (left: readonly string[], right: readonly string[]) =>
      Array.isArray(right) && left.length === right.length && left.every((value, i) => value === right[i]);
    if (!same(snapshot.accounts, authority.accounts) || !same(snapshot.devices, authority.devices)) {
      throw Error('RECOVERY_BLOCKED');
    }
    return prepareRestoredSessions(snapshot.grants, authority, revision, async () => {
      await client.query('DELETE FROM managed.history_requests');
      await client.query('DELETE FROM managed.objects WHERE expires_at IS NOT NULL');
      await client.query('UPDATE managed.accounts SET generation=generation+1');
    });
  });
}
