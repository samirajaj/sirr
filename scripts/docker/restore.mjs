import assert from 'node:assert/strict';
import { withProject } from './probe.mjs';

// Synthetic, single-writer fixture. No host paths, production backups or user keys.
await withProject(new URL('restore.yml', import.meta.url), {}, compose => {
  const exec = (service, ...args) => compose('exec', '-T', service, ...args);
  const query = (service, sql) => exec(service, 'psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', sql);
  const start = service => compose('up', '-d', '--wait', '--wait-timeout', '60', service);
  start('source');
  // Quiescent cutoff. Treat random data as an opaque storage object.
  exec('source', 'sh', '-ec', 'dd if=/dev/urandom of=/private/sample bs=1024 count=64 2>/dev/null');
  const digest = service => exec(service, 'sha256sum', '/private/sample').split(' ')[0];
  const expected = digest('source');
  assert.match(expected, /^[a-f0-9]{64}$/);
  query('source', "CREATE TABLE objects (name text PRIMARY KEY, bytes bigint, digest text); " +
    "INSERT INTO objects VALUES ('sample', 65536, '" + expected + "')");
  exec('source', 'sh', '-ec', [
    'cd /snapshot',
    'pg_dump -U postgres -Fc -f managed.dump postgres',
    'cp /private/sample sample',
    'sha256sum managed.dump sample > manifest',
  ].join(' && '));
  compose('stop', 'source');
  const startTime = Date.now();
  start('target');
  assert.equal(query('target', "SELECT to_regclass('public.objects') IS NULL"), 't');
  exec('target', 'sh', '-ec', [
    'test ! -e /private/sample',
    'cd /snapshot',
    'sha256sum -c manifest',
    'pg_restore --exit-on-error --single-transaction -U postgres -d postgres managed.dump',
    'cp sample /private/sample',
  ].join(' && '));
  const check = () => {
    const size = exec('target', 'stat', '-c', '%s', '/private/sample');
    return query('target', "SELECT bytes || '|' || digest FROM objects WHERE name='sample'") === size + '|' + digest('target');
  };
  assert.ok(check());
  assert.equal(digest('target'), expected);
  console.log('PASS independent database and media restore in ms', Date.now() - startTime);
  exec('target', 'sh', '-ec', 'printf x >> /private/sample');
  assert.equal(check(), false);
  console.log('PASS mismatched object rejected');
});
