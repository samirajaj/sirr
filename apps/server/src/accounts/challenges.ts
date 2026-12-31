import type { Pool, PoolClient } from 'pg';
import { requireAccess } from './credentials.js';
import { inspect, limit, transaction } from './sessions.js';

export type Management = 'provision' | 'enable' | 'disable' | 'reset';
export type Action = 'login' | Management;
export interface Pending {
  action: 'register' | Action;
  context: {
    enrollment?: string; admin?: string; generation?: string; target?: string; revision?: string;
    otp?: string;
    factor?: { salt: string; encrypted: string };
    password?: { nonce: string; digest: string };
  };
  challenge: string;
  expires_at: Date;
}

export async function save(client: PoolClient, id: Buffer, action: Pending['action'], context: Pending['context'], challenge: string) {
  await client.query('INSERT INTO managed.challenges(session_id,action,context,challenge) VALUES ($1,$2,$3,$4) ' +
    'ON CONFLICT (session_id) DO UPDATE SET action=EXCLUDED.action, context=EXCLUDED.context, ' +
    'challenge=EXCLUDED.challenge, expires_at=EXCLUDED.expires_at, attempts=0', [id, action, context, challenge]);
}

// Consume passkey challenges even when a verification attempt fails.
export async function consume(pool: Pool, id: Buffer, csrf: string): Promise<Pending> {
  return transaction(pool, async client => {
    await inspect(client, id, csrf);
    const { rows: [pending] } = await client.query<Pending>('DELETE FROM managed.challenges ' +
      "WHERE session_id=$1 AND NOT (context ? 'otp') AND expires_at>clock_timestamp() " +
      'RETURNING action,context,challenge,expires_at', [id]);
    requireAccess(pending);
    return pending;
  });
}

// Commit the attempt before verification. Wrong or just-used codes can be
// retried without obtaining another operator code or scanning a second QR.
export async function countAttempt(pool: Pool, id: Buffer, csrf: string, challenge: unknown) {
  requireAccess(typeof challenge === 'string' && challenge.length === 43);
  const admin = await transaction(pool, async client => {
    await inspect(client, id, csrf);
    const { rows: [row] } = await client.query('UPDATE managed.challenges SET attempts=attempts+1 ' +
      "WHERE session_id=$1 AND challenge=$2 AND context ? 'otp' AND attempts<5 " +
      "AND expires_at>clock_timestamp() RETURNING context->>'admin' AS admin", [id, challenge]);
    requireAccess(row);
    return row.admin;
  });
  if (admin) await limit(pool, 'otp:' + admin, 8);
}

export async function takeAttempt(client: PoolClient, id: Buffer, challenge: unknown) {
  const { rows: [pending] } = await client.query<Pending>('DELETE FROM managed.challenges ' +
    "WHERE session_id=$1 AND challenge=$2 AND context ? 'otp' AND expires_at>clock_timestamp() " +
    'RETURNING action,context,challenge,expires_at', [id, challenge]);
  requireAccess(pending);
  return pending;
}
