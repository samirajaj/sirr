import { timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TextPage, TextDevice } from '@sirr/contracts';
import { type Actor, requireAccess, username } from '../accounts/credentials.js';
import { hash } from '../accounts/sessions.js';

interface Bound {
  device_id: string;
  generation: string;
  account_id: string;
  approved_peer: string | null;
  public_key: Buffer;
  proof: Buffer;
}
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function binary(value: unknown, min: number, max: number) {
  requireAccess(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value));
  const decoded = Buffer.from(value, 'base64url');
  requireAccess(decoded.length >= min && decoded.length <= max && decoded.toString('base64url') === value);
  return decoded;
}

export async function textCommand(client: PoolClient, actor: Actor, input: Record<string, unknown>) {
  requireAccess(!actor.temporary);
  const target = actor.admin ? username(input.target) : actor.login;
  requireAccess(actor.admin || input.target === 'admin');
  const { rows: [member] } = await client.query(
    'SELECT id,administrator_id,conversation_id AS room FROM managed.accounts ' +
    'WHERE login=$1 AND NOT is_admin AND enabled AND (id=$2 OR administrator_id=$2)', [target, actor.id]);
  requireAccess(member);
  const room: string = member.room;
  const peer = actor.admin ? member.id : member.administrator_id;
  const { action } = input;
  if (action === 'locate') return { room, generation: actor.generation };
  requireAccess(input.room === room && typeof input.proof === 'string' && /^[\w-]{43}$/.test(input.proof));
  const writes = ['bind','replace','approve','send'].includes(String(action));
  requireAccess(writes || action === 'read');
  // A read and a send must observe the same verified pair as their data query.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7701))', [room]);
  const enabled = await client.query('SELECT id FROM managed.accounts WHERE enabled AND (id=$2 OR (id=$1 AND generation=$3)) ' +
    'ORDER BY id ' + (writes ? 'FOR UPDATE' : 'FOR SHARE'), [actor.id, peer, actor.generation]);
  requireAccess(enabled.rowCount === 2);
  const { rows } = await client.query<Bound>('SELECT b.* FROM managed.text_devices b JOIN managed.accounts a ' +
    'ON b.account_id=a.id AND b.generation=a.generation WHERE b.conversation_id=$1', [room]);
  let mine = rows.find(row => row.account_id === actor.id);
  const other = rows.find(row => row.account_id === peer);
  const proof = hash(input.proof);
  if (action === 'bind' || action === 'replace') {
    const key = binary(input.key, 128, 4096);
    if (mine && !timingSafeEqual(mine.proof, proof)) {
      if (action !== 'replace') return { state: 'elsewhere', previous: mine.device_id };
      requireAccess(input.previous === mine.device_id);
      await client.query('UPDATE managed.devices SET authorized=false WHERE id IN ($1,$2)', [mine.device_id, other?.device_id]);
      await client.query('DELETE FROM managed.text_devices WHERE device_id=$1', [mine.device_id]);
      await client.query('UPDATE managed.text_devices SET approved_peer=NULL WHERE conversation_id=$1', [room]);
      mine = undefined;
    }
    if (!mine) {
      const result = await client.query<Bound>('WITH created AS (INSERT INTO managed.devices(account_id) VALUES ($1) RETURNING id) ' +
        'INSERT INTO managed.text_devices(conversation_id,account_id,generation,device_id,public_key,proof) ' +
        'SELECT $2,$1,$3,id,$4,$5 FROM created RETURNING *', [actor.id, room, actor.generation, key, proof]);
      mine = result.rows[0];
    }
    requireAccess(mine && mine.public_key.equals(key));
  }
  requireAccess(mine && timingSafeEqual(mine.proof, proof));
  if (!other) return { state: 'waiting' };
  const endpoints: TextDevice = { id: mine.device_id, peer: other.device_id, key: other.public_key.toString('base64url') };
  if (action === 'approve') {
    requireAccess(input.peer === other.device_id && input.id === mine.device_id);
    await client.query('UPDATE managed.text_devices SET approved_peer=$2 WHERE device_id=$1', [mine.device_id, other.device_id]);
    mine.approved_peer = other.device_id;
    if (other.approved_peer === mine.device_id) {
      for (const endpoint of [mine, other]) {
        await client.query('UPDATE managed.devices SET authorized=true WHERE id=$1', [endpoint.device_id]);
        await client.query('SELECT managed.enroll_future($1,$2,$3,$4)',
          [endpoint.account_id, endpoint.generation, endpoint.device_id, room]);
      }
    }
  }
  if (mine.approved_peer !== other.device_id || other.approved_peer !== mine.device_id) {
    return { ...endpoints, state: 'compare', approved: mine.approved_peer === other.device_id };
  }
  const access = [actor.id, actor.generation, mine.device_id, room];
  const ok = await client.query('SELECT 1 WHERE managed.can_access($1,$2,$3,$4)', access);
  requireAccess(ok.rowCount === 1);
  if (action === 'send') {
    requireAccess(input.peer === other.device_id && typeof input.command === 'string' && uuid.test(input.command));
    const data = binary(input.ciphertext, 128, 16384);
    const { rows: [receipt] } = await client.query(
      'SELECT managed.append_message($1,$2,$3,$4,$5,$6) AS sequence', [...access, input.command, data]);
    return { state: 'sent', sequence: receipt.sequence };
  }
  const before = input.before;
  const after = input.after;
  requireAccess(!(before && after));
  for (const cursor of [before, after]) {
    requireAccess(cursor === undefined || (typeof cursor === 'string' && /^[1-9]\d{0,17}$/.test(cursor)));
  }
  const page = await client.query(
    'SELECT m.sequence,m.device_id AS sender,m.command_id AS command,m.ciphertext,m.accepted_at AS at ' +
    'FROM managed.messages m JOIN managed.device_history h ON h.conversation_id=m.conversation_id ' +
    'WHERE h.device_id=$1 AND m.conversation_id=$2 AND m.sequence>=h.first_sequence ' +
    'AND ($3::bigint IS NULL OR m.sequence<$3) AND ($4::bigint IS NULL OR m.sequence>$4) ' +
    'ORDER BY m.sequence ' + (after ? 'ASC' : 'DESC') + ' LIMIT 31', [mine.device_id, room, before, after]);
  const records = page.rows.slice(0, 30).map(row => ({ ...row, ciphertext: row.ciphertext.toString('base64url') }));
  return { ...endpoints, state: 'ready', more: page.rows.length > 30, messages: after ? records : records.reverse() } satisfies TextPage;
}
