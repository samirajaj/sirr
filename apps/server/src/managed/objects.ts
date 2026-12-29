import type { IncomingMessage, ServerResponse } from 'node:http';
import { once } from 'node:events';
import type { Pool, PoolClient } from 'pg';
import type { VerifiedSession } from './access.js';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const expired = 'DELETE FROM managed.objects WHERE expires_at <= clock_timestamp()';

export async function finalize(client: PoolClient, session: VerifiedSession, room: string, id: string, sequence: string) {
  const result = await client.query(
    'UPDATE managed.objects SET expires_at=NULL WHERE id=$1 AND conversation_id=$2 AND account_id=$3 ' +
    'AND device_id=$4 AND generation=$5 AND expires_at > clock_timestamp()',
    [id, room, session.accountId, session.deviceId, session.generation]);
  if (!result.rowCount) throw new Error('NOT_FOUND');
  await client.query('INSERT INTO managed.attachments(id,conversation_id,finalized) VALUES ($1,$2,true)', [id, room]);
  await client.query('UPDATE managed.messages SET attachment_id=$1 WHERE conversation_id=$2 AND sequence=$3',
    [id, room, sequence]);
}

export class PrivateObjects {
  #active = 0;

  constructor(private readonly pool: Pool, private readonly userLimit = 100_000_000,
    private readonly totalLimit = 1_000_000_000) {
    for (const value of [userLimit, totalLimit]) {
      if (!Number.isSafeInteger(value) || value < 1) throw new Error('INVALID');
    }
  }

  async sweep() { await this.pool.query(expired); }

  async stage(req: IncomingMessage, s: VerifiedSession, room: string, verify: () => void) {
    if (this.#active >= 4) throw new Error('LIMITED');
    const command = req.headers['idempotency-key'];
    const length = Number(req.headers['x-sirr-bytes']);
    if (typeof command !== 'string' || !uuid.test(command) || req.headers['content-encoding'] ||
        req.headers['content-type'] !== 'application/octet-stream' ||
        !Number.isSafeInteger(length) || length <= 0) throw new Error('INVALID');
    if (length > 5_000_000) throw new Error('TOO_LARGE');
    this.#active++;
    try {
      const data = Buffer.alloc(length);
      let received = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (received + chunk.length > length) throw new Error('TOO_LARGE');
        chunk.copy(data, received);
        received += chunk.length;
      }
      if (received !== length || !req.complete) throw new Error('INVALID');
      verify();
      const client = await this.pool.connect();
      let discard = false;
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(7219101)');
        await client.query(expired);
        const access = await client.query('SELECT managed.can_access($1,$2,$3,$4) AS allowed',
          [s.accountId, s.generation, s.deviceId, room]);
        if (!access.rows[0].allowed) throw new Error('NOT_FOUND');
        const previous = await client.query(
          'SELECT id,conversation_id,generation,ciphertext=$3 AS matches FROM managed.objects WHERE device_id=$1 AND command_id=$2',
          [s.deviceId, command, data]);
        let id = previous.rows[0]?.id;
        if (id) {
          const row = previous.rows[0];
          if (!row.matches || row.conversation_id !== room || BigInt(row.generation) !== s.generation) {
            throw new Error('CONFLICT');
          }
        } else {
          const result = await client.query(
            'SELECT COALESCE(sum(octet_length(ciphertext)),0) AS total,' +
            ' COALESCE(sum(octet_length(ciphertext)) FILTER (WHERE conversation_id=$1),0) AS used FROM managed.objects', [room]);
          if (Number(result.rows[0].total) + length > this.totalLimit ||
              Number(result.rows[0].used) + length > this.userLimit) throw new Error('QUOTA');
          const inserted = await client.query(
            'INSERT INTO managed.objects(conversation_id,account_id,device_id,generation,command_id,ciphertext) ' +
            'VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [room, s.accountId, s.deviceId, s.generation, command, data]);
          id = inserted.rows[0].id;
        }
        verify();
        await client.query('COMMIT');
        return { attachmentId: id };
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { discard = true; }
        throw error;
      } finally { client.release(discard); }
    } finally { this.#active--; }
  }

  async cancel(s: VerifiedSession, room: string, id: string) {
    if (!uuid.test(id)) throw new Error('NOT_FOUND');
    const result = await this.pool.query(
      'DELETE FROM managed.objects WHERE id=$1 AND conversation_id=$2 AND account_id=$3 AND generation=$4 ' +
      'AND device_id=$5 AND expires_at IS NOT NULL AND managed.can_access($3,$4,$5,$2)',
      [id, room, s.accountId, s.generation, s.deviceId]);
    if (!result.rowCount) throw new Error('NOT_FOUND');
  }

  async download(res: ServerResponse, s: VerifiedSession, room: string, id: string, verify: () => void) {
    if (this.#active >= 4) throw new Error('LIMITED');
    this.#active++;
    try {
      const { rows } = await this.pool.query(
        'SELECT ciphertext FROM managed.objects WHERE id=$1 AND conversation_id=$2 AND expires_at IS NULL ' +
        'AND managed.can_access($3,$4,$5,$2,$1)', [id, room, s.accountId, s.generation, s.deviceId]);
      if (!rows.length) throw new Error('NOT_FOUND');
      const data: Buffer = rows[0].ciphertext;
      for (let offset = 0; offset < data.length; offset += 65536) {
        const access = await this.pool.query('SELECT managed.can_access($1,$2,$3,$4,$5) AS allowed',
          [s.accountId, s.generation, s.deviceId, room, id]);
        if (!access.rows[0].allowed || res.destroyed) throw new Error('NOT_FOUND');
        verify();
        if (!offset) res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length,
          'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'none' });
        if (!res.write(data.subarray(offset, offset + 65536))) {
          await once(res, 'drain', { signal: AbortSignal.timeout(5000) });
        }
      }
      res.end();
    } finally { this.#active--; }
  }
}
