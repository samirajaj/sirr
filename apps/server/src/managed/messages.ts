import type { IncomingMessage } from 'node:http';
import type { Pool } from 'pg';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { VerifiedSession } from './access.js';
import { finalize } from './objects.js';

const commandId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const key = randomBytes(32);
const size = 30;

export async function readEnvelope(req: IncomingMessage) {
  const id = req.headers['idempotency-key'];
  const attachment = req.headers['x-sirr-upload'] ?? null;
  if (attachment !== null && (typeof attachment !== 'string' || !commandId.test(attachment))) throw new Error('INVALID');
  if (typeof id !== 'string' || !commandId.test(id) || req.headers['content-encoding'] ||
      req.headers['content-type'] !== 'application/octet-stream') throw new Error('INVALID');
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 16_384) throw new Error('TOO_LARGE');
    chunks.push(chunk);
  }
  if (bytes === 0 || !req.complete) throw new Error('INVALID');
  return { id, attachment, data: Buffer.concat(chunks, bytes) };
}

export async function append(pool: Pool, session: VerifiedSession, room: string,
  command: { id: string; attachment: string | null; data: Buffer }, revalidate: () => void) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    // Match the lock order used in managed.append_message before detecting a retry.
    await client.query('SELECT id FROM managed.accounts WHERE id=$1 OR conversation_id=$2 ORDER BY id FOR UPDATE',
      [session.accountId, room]);
    const existing = await client.query(
      'SELECT sequence, attachment_id FROM managed.messages WHERE conversation_id=$1 AND device_id=$2 AND command_id=$3',
      [room, session.deviceId, command.id]);
    revalidate();
    const { rows: [record] } = await client.query('SELECT managed.append_message($1,$2,$3,$4,$5,$6) AS sequence',
      [session.accountId, session.generation, session.deviceId, room, command.id, command.data]);
    if (existing.rowCount) {
      if (existing.rows[0].attachment_id !== command.attachment) throw new Error('CONFLICT');
    } else if (command.attachment) {
      await finalize(client, session, room, command.attachment, record.sequence);
    }
    const { rows: [receipt] } = await client.query(
      'SELECT sequence, accepted_at AS "acceptedAt" FROM managed.messages WHERE conversation_id=$1 AND sequence=$2',
      [room, record.sequence]);
    revalidate();
    await client.query('COMMIT');
    return { created: existing.rowCount === 0, receipt: { ...receipt, commandId: command.id } };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally { client.release(discard); }
}

export async function history(pool: Pool, session: VerifiedSession, room: string, cursor?: string) {
  // Keep cursors scoped to the issuing process, account, device and trust generation.
  function tag(value: string) {
    return createHmac('sha256', key).update(JSON.stringify([
      session.accountId, session.deviceId, session.generation.toString(), room, value,
    ])).digest();
  }
  let high: string | null = null;
  let before: string | null = null;
  if (cursor !== undefined) {
    const match = /^(\d{1,19})\.(\d{1,19})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
    if (!match || !timingSafeEqual(tag(match[1] + '.' + match[2]), Buffer.from(match[3]!, 'base64url'))) {
      throw new Error('NOT_FOUND');
    }
    high = match[1]!;
    before = match[2]!;
  }
  const { rows } = await pool.query(
    'SELECT COALESCE($5::bigint, a.last_sequence) AS watermark, m.sequence, m.ciphertext, m.accepted_at, m.attachment_id ' +
    'FROM managed.accounts a JOIN managed.device_history h ON h.device_id=$4 AND h.conversation_id=a.conversation_id ' +
    'LEFT JOIN managed.messages m ON m.conversation_id=a.conversation_id AND m.sequence>=h.first_sequence ' +
    'AND m.sequence <= COALESCE($5::bigint, a.last_sequence) AND ($6::bigint IS NULL OR m.sequence < $6) ' +
    'WHERE a.conversation_id=$1 AND managed.can_access($2,$3,$4,$1) ORDER BY m.sequence DESC LIMIT $7',
    [room, session.accountId, session.generation, session.deviceId, high, before, size + 1]);
  if (!rows.length) throw new Error('NOT_FOUND');
  const watermark = rows[0].watermark;
  const messages = rows.slice(0, size).filter(row => row.sequence).map(row => ({
    sequence: row.sequence, ciphertext: row.ciphertext.toString('base64url'), acceptedAt: row.accepted_at,
    attachmentId: row.attachment_id,
  }));
  const value = watermark + '.' + messages.at(-1)?.sequence;
  return { watermark, messages, next: rows.length > size ? value + '.' + tag(value).toString('base64url') : null };
}
