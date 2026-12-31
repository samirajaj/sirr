import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { databaseConfig } from './dist/database.js';

const manifest = [
  '001-managed-conversations.sql',
  '002-managed-messages.sql',
  '003-private-objects.sql',
  '004-device-history.sql',
  '005-account-access.sql',
  '006-authenticator.sql',
  '007-text-devices.sql',
];

export async function plan() {
  return Promise.all(manifest.map(async filename => {
    const file = new URL('./migrations/' + filename, import.meta.url);
    const source = (await readFile(file, 'utf8')).replaceAll('\r\n', '\n').trim();
    // Keep individual SQL files runnable for disposable test databases.
    // The release runner owns the transaction for the entire reviewed batch.
    const sql = /^BEGIN;\n([\s\S]+)\nCOMMIT;$/.exec(source)?.[1];
    if (!sql || /^\s*(?:BEGIN|COMMIT|ROLLBACK|END TRANSACTION)\s*;/im.test(sql)) {
      throw new Error('Invalid migration boundary');
    }
    return { filename, sql, checksum: createHash('sha256').update(source).digest('hex') };
  }));
}

export async function migrate(pool, steps) {
  steps ??= await plan();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL search_path = pg_catalog; SET LOCAL lock_timeout = '8s'");
    await client.query('SELECT pg_advisory_xact_lock(527401, 1)');
    const { rows: [state] } = await client.query(
      "SELECT to_regnamespace('managed') AS namespace, to_regclass('managed.schema_migrations') AS ledger");
    if (state.namespace && !state.ledger) throw new Error('Unmanaged schema');
    const history = state.ledger ? (await client.query(
      'SELECT filename, checksum FROM managed.schema_migrations ORDER BY filename')).rows : [];
    if ((state.ledger && !history.length) || history.some(({ filename, checksum }, i) =>
      steps[i]?.filename !== filename || steps[i]?.checksum !== checksum)) {
      throw new Error('Unrecognized migration history');
    }
    for (const [index, step] of steps.entries()) {
      if (index < history.length) continue;
      await client.query(step.sql);
      if (index === 0) await client.query(
        'CREATE TABLE managed.schema_migrations (filename text PRIMARY KEY, checksum text NOT NULL,' +
        ' applied_at timestamptz NOT NULL DEFAULT clock_timestamp())');
      await client.query('INSERT INTO managed.schema_migrations(filename,checksum) VALUES ($1,$2)',
        [step.filename, step.checksum]);
    }
    if ((await client.query('COMMIT')).command !== 'COMMIT') throw new Error('Batch aborted');
    return steps.length - history.length;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(true); }
}

export function releaseTarget(env) {
  return env.VERCEL === '1' && env.VERCEL_ENV === 'production' &&
    env.VERCEL_GIT_REPO_OWNER === 'samirajaj' && env.VERCEL_GIT_REPO_SLUG === 'sirr' &&
    env.VERCEL_GIT_COMMIT_REF === 'main' &&
    (env.VERCEL_PROJECT_PRODUCTION_URL === 'sirr-website.vercel.app' ||
      (!env.VERCEL_PROJECT_PRODUCTION_URL && env.SIRR_PUBLIC_SITE_URL === 'https://sirr-website.vercel.app'));
}

export function connection(env) {
  const pooled = databaseConfig(env.DATABASE_URL);
  if (!env.DATABASE_URL_UNPOOLED) return pooled;
  const direct = databaseConfig(env.DATABASE_URL_UNPOOLED);
  const sameHost = direct.host === pooled.host || (direct.host.endsWith('.neon.tech') &&
    direct.host === pooled.host.replace(/-pooler\./, '.'));
  if (!sameHost || direct.database !== pooled.database || direct.user !== pooled.user || direct.port !== pooled.port) {
    throw new Error('Connection targets differ');
  }
  return direct;
}

async function run(mode, env) {
  if (mode === '--vercel' && (!releaseTarget(env) || !env.DATABASE_URL)) {
    console.log('Database release skipped for this build.');
    return;
  }
  if (mode !== '--vercel' && mode !== '--apply') throw new Error('Missing execution mode');
  const pool = new Pool({ ...connection(env), max: 1, query_timeout: 20_000, connectionTimeoutMillis: 10_000 });
  pool.on('error', () => {});
  try {
    console.log('Applied database migrations:', await migrate(pool));
  } finally { await pool.end(); }
}

if (import.meta.main) {
  run(process.argv[2], process.env).catch(() => {
    console.error('Database release failed. Check the target, permissions and migration history privately.');
    process.exitCode = 1;
  });
}
