import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { withTestDatabase } from './conversations.mjs';
import { connection, migrate, plan, releaseTarget } from '../../apps/server/migrate.mjs';
import { createApplication } from '../../apps/server/dist/app.js';

const target = {
  VERCEL: '1', VERCEL_ENV: 'production', VERCEL_GIT_REPO_OWNER: 'samirajaj',
  VERCEL_GIT_REPO_SLUG: 'sirr', VERCEL_GIT_COMMIT_REF: 'main',
  VERCEL_PROJECT_PRODUCTION_URL: 'sirr-website.vercel.app',
};
assert.equal(releaseTarget(target), true);
for (const key of Object.keys(target)) assert.equal(releaseTarget({ ...target, [key]: 'preview' }), false);
assert.equal(releaseTarget({ ...target, VERCEL_PROJECT_PRODUCTION_URL: 'sirr.vercel.app',
  SIRR_PUBLIC_SITE_URL: 'https://sirr-website.vercel.app' }), false);
const urls = { DATABASE_URL: 'postgres://operator:synthetic@ep-a-pooler.example.neon.tech/db',
  DATABASE_URL_UNPOOLED: 'postgres://operator:synthetic@ep-a.example.neon.tech/db' };
assert.equal(connection(urls).host, 'ep-a.example.neon.tech');
assert.throws(() => connection({ ...urls, DATABASE_URL_UNPOOLED: urls.DATABASE_URL_UNPOOLED + '2' }));
const steps = await plan();
assert.deepEqual(steps.map(step => step.filename),
  (await readdir(new URL('../../apps/server/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort());

await withTestDatabase(async ({ pool, url }) => {
  process.env.DATABASE_URL = url;
  const app = await createApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const endpoint = (await app.getUrl()) + '/api/v1/accounts/status';
    const probe = async (status, storage) => {
      const result = await fetch(endpoint);
      assert.equal(result.status, status);
      assert.equal(result.headers.get('cache-control'), 'no-store');
      assert.deepEqual(await result.json(), { storage });
    };
    await probe(503, 'unavailable');
    const broken = structuredClone(steps);
    broken.at(-1).sql += '\nSELECT 1 / 0;';
    await assert.rejects(migrate(pool, broken), { code: '22012' });
    assert.equal((await pool.query("SELECT to_regnamespace('managed') AS name")).rows[0].name, null);
    const counts = await Promise.all([migrate(pool), migrate(pool)]);
    assert.deepEqual(counts.sort((a,b) => a-b), [0, steps.length]);
    await probe(200, 'ready');
    const issue = async () => (await pool.query('SELECT managed.begin_enrollment() AS code')).rows[0].code;
    const one = await issue();
    const two = await issue();
    assert.ok(one !== two && /^[0-9a-f]{64}$/.test(two));
    assert.equal(await migrate(pool), 0);
    const check = await pool.query("SELECT 1 FROM managed.enrollment WHERE digest=sha256(convert_to($1,'UTF8')) " +
      "AND NOT claimed AND expires_at > now() AND expires_at <= now() + interval '10 minutes'", [two]);
    assert.equal(check.rowCount, 1);
    await assert.rejects(migrate(pool, steps.slice(0, -1)), /Unrecognized/);
    await pool.query("UPDATE managed.schema_migrations SET checksum='unexpected' WHERE filename=$1", [steps[0].filename]);
    await assert.rejects(migrate(pool), /Unrecognized/);
    await pool.query('ALTER TABLE managed.schema_migrations RENAME TO unknown_ledger');
    await assert.rejects(migrate(pool), /Unmanaged/);
  } finally { await app.close(); }
}, false);

console.log('PASS release targeting, rollback, concurrency, storage probe, one-use code rotation and history guards');
