import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { ManagedSessions } from '../../apps/server/dist/managed/sessions.js';
import { listenManaged } from '../../apps/server/dist/managed/gateway.js';
import { PrivateObjects } from '../../apps/server/dist/managed/objects.js';
import { withProject } from './probe.mjs';

const { Pool } = createRequire(new URL('../../apps/server/package.json', import.meta.url))('pg');
const migrations = new URL('../../apps/server/migrations/', import.meta.url);

export async function withTestDatabase(run, initialize = true) {
  await withProject(new URL('../../compose.dev.yml', import.meta.url), {
    POSTGRES_PORT: '0', POSTGRES_USER: 'sirr_dev', POSTGRES_DB: 'sirr_dev',
  }, async (compose, docker, password) => {
    compose('up', '-d', '--wait', '--wait-timeout', '60', 'postgres');
    const address = compose('port', 'postgres', '5432');
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    const connect = database => new Pool({ host: '127.0.0.1', port: Number(address.split(':')[1]), password,
      database, user: 'sirr_dev', max: 4, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
    const pool = connect('sirr_dev');
    try {
      if (initialize) {
        for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
          await pool.query(readFileSync(new URL(file, migrations), 'utf8'));
        }
      }
      await run({ pool, compose, docker, connect, url: 'postgresql://sirr_dev:' + password + '@' + address + '/sirr_dev?sslmode=disable' });
    } finally { await pool.end(); }
  });
}

export async function withConversations(check, limits = [], tls) {
  await withTestDatabase(async ({ pool, compose, docker, connect }) => {
    const sessions = new ManagedSessions();
    let listener;
    try {
      async function provision(login, admin) {
        const { rows: [account] } = await pool.query(
          'INSERT INTO managed.accounts (login,is_admin,enabled,administrator_id,conversation_id) ' +
          'VALUES ($1,$2,true,$3,CASE WHEN $2 THEN NULL ELSE gen_random_uuid() END) RETURNING id,conversation_id',
          [login, !admin, admin?.id ?? null]);
        const { rows: [device] } = await pool.query(
          'INSERT INTO managed.devices(account_id,authorized) VALUES ($1,true) RETURNING id', [account.id]);
        const verified = { accountId: account.id, generation: 1n, deviceId: device.id };
        const { cookie, csrf } = sessions.issue(verified);
        return { id: account.id, room: account.conversation_id, verified, cookie: cookie.split(';')[0], csrf };
      }
      const admin = await provision('admin');
      const member = await provision('member', admin);
      const other = await provision('other', admin);
      for (const principal of [member, other]) {
        for (const actor of [admin, principal]) {
          await pool.query('SELECT managed.enroll_future($1,1,$2,$3)',
            [actor.id, actor.verified.deviceId, principal.room]);
        }
      }
      const objects = new PrivateObjects(pool, ...limits);
      listener = await listenManaged(pool, sessions, objects, tls);
      const { origin } = listener;
      async function request(actor, path, init = {}) {
        return fetch(origin + '/api/v1/' + path, {
          ...init, headers: { Origin: origin, Cookie: actor?.cookie ?? '', 'X-Sirr-CSRF': actor?.csrf ?? '', ...init.headers },
          signal: AbortSignal.timeout(8000),
        });
      }
      await check({ pool, admin, member, other, request, sessions, ...listener, compose, docker, connect, objects });
    } finally {
      await listener?.close();
    }
  });
}
