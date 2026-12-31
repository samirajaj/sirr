import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { type Actor, audit, authenticate, replaceTemporary, requireAccess, username, verifier } from './credentials.js';
import { type Management, consume, countAttempt, takeAttempt } from './challenges.js';
import { enroll, register } from './enrollment.js';
import { confirm, prompt } from './passkeys.js';
import { type Reply, clearCookie, hash, inspect, issue, limit, start, transaction, view } from './sessions.js';
import { textCommand } from '../managed/text.js';

async function manage(client: PoolClient, admin: Actor, action: Management, login: string, revision?: string) {
  requireAccess(admin.admin && !admin.temporary);
  let target: string;
  if (action === 'provision') {
    const { rows: [account] } = await client.query('INSERT INTO managed.accounts ' +
      '(login,is_admin,enabled,administrator_id,conversation_id) VALUES ($1,false,true,$2,gen_random_uuid()) RETURNING id',
      [login, admin.id]);
    target = account.id;
  } else {
    const { rows: [account] } = await client.query('UPDATE managed.accounts SET generation=generation+1, enabled=$4 ' +
      'WHERE login=$1 AND administrator_id=$2 AND generation=$3 AND NOT is_admin RETURNING id',
      [login, admin.id, revision, action !== 'disable']);
    requireAccess(account);
    target = account.id;
    await client.query('DELETE FROM managed.web_sessions WHERE account_id=$1', [target]);
    await client.query('UPDATE managed.devices SET authorized=false WHERE account_id=$1 AND authorized', [target]);
    await client.query('DELETE FROM managed.history_requests WHERE account_id=$1', [target]);
    await client.query('DELETE FROM managed.objects WHERE account_id=$1 AND expires_at IS NOT NULL', [target]);
    await client.query('DELETE FROM managed.passwords WHERE account_id=$1', [target]);
  }
  await audit(client, admin.id, target, action);
  const state = await view(client, admin);
  if (action === 'disable') return { body: state };
  const temporary = randomBytes(24).toString('base64url');
  const password = await verifier(temporary);
  await client.query('INSERT INTO managed.passwords(account_id,nonce,digest,temporary_until) ' +
    "VALUES ($1,$2,$3,clock_timestamp()+interval '24 hours')", [target, password.nonce, password.digest]);
  return { body: { ...state, temporary } };
}

export async function access(pool: Pool, origin: string, token: string | undefined, csrf: string | undefined,
  data: Record<string, unknown>): Promise<Reply> {
  const { op } = data;
  if (op === 'start') return start(pool, token);
  requireAccess(token && csrf && /^[A-Za-z0-9_-]{43}$/.test(csrf));
  const id = hash(token);
  if (op === 'text' && data.action !== 'read') await limit(pool, 'text:' + token, 60);
  if (op === 'login' || op === 'setup' || op === 'recover') {
    await limit(pool, 'sign-in', 60);
    await limit(pool, op === 'login' ? 'login:' + username(data.name) : op === 'recover' ? 'login:admin' : 'setup', 10);
  }
  if (op === 'otp') await countAttempt(pool, id, csrf, data.challenge);
  const passkey = op === 'register' || op === 'assert' ? await consume(pool, id, csrf) : undefined;
  return transaction(pool, async client => {
    const actor = await inspect(client, id, csrf, op === 'text', op === 'text' && data.action === 'read');
    const pending = op === 'otp' ? await takeAttempt(client, id, data.challenge) : passkey;
    switch (op) {
      case 'trial-clock': {
        requireAccess(actor && !actor.temporary && typeof data.minutes === 'number' &&
          Number.isInteger(data.minutes) && data.minutes >= 5 && data.minutes <= 1440);
        // Only issue a start time. Browser connections and content stay off this service.
        return { body: { ends: Date.now() + data.minutes * 60_000 } };
      }
      case 'text':
        requireAccess(actor && !actor.temporary);
        return { body: await textCommand(client, actor, data) };
      case 'logout':
        await client.query('DELETE FROM managed.web_sessions WHERE id=$1', [id]);
        if (actor) await audit(client, actor.id, actor.id, 'logout');
        return { cookie: clearCookie, body: { state: 'guest' } };
      case 'list':
        requireAccess(actor && !actor.temporary);
        return { body: await view(client, actor) };
      case 'recover':
      case 'setup':
        requireAccess(!actor);
        return enroll(client, token, origin, data);
      case 'login': {
        requireAccess(!actor);
        const account = await authenticate(client, username(data.name), data.password);
        if (account.admin) return prompt(client, token, origin, account, 'login', undefined, data.password);
        await audit(client, account.id, account.id, 'login');
        return issue(client, id, account);
      }
      case 'change':
        requireAccess(actor?.temporary);
        await replaceTemporary(client, actor, data.password);
        return issue(client, id);
      case 'provision':
      case 'reset':
      case 'disable':
      case 'enable':
        requireAccess(actor?.admin);
        return prompt(client, token, origin, actor, op, username(data.target));
      case 'register':
      case 'otp':
      case 'assert': {
        requireAccess(pending);
        if (pending.action === 'register') {
          requireAccess(!actor);
          return register(client, pending, origin, token, data);
        }
        const { admin, seed } = await confirm(client, pending, origin, token, data, actor);
        if (pending.action === 'login') {
          await audit(client, admin.id, admin.id, 'login');
          return issue(client, id, admin, seed);
        }
        const { target, revision } = pending.context;
        requireAccess(target);
        return manage(client, admin, pending.action, target, revision);
      }
      default: throw new Error('Unsupported request');
    }
  });
}
