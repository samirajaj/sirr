import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { withProject } from './probe.mjs';

await withProject(new URL('hosting.yml', import.meta.url), {}, async (compose, docker) => {
  try {
    compose('up', '-d', '--wait', '--wait-timeout', '60');
  } catch (error) {
    console.error(compose('logs', '--tail', '12', 'service', 'db', 'recovery'));
    throw error;
  }
  const exec = (name, ...args) => compose('exec', '-T', name, ...args);
  const connection = 'host=db dbname=postgres user=postgres sslmode=verify-full sslrootcert=/trust/db.crt';
  const sql = statement => exec('client', 'psql', '-XAt', connection, '-v', 'ON_ERROR_STOP=1', '-c', statement);
  const tls = sql('SELECT version FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl');
  assert.match(tls, /^TLSv1\.[23]$/);
  sql('CREATE ROLE reader NOLOGIN; CREATE TABLE sample (id integer primary key); INSERT INTO sample VALUES (42); GRANT SELECT ON sample TO reader');
  assert.equal(sql('SET ROLE reader; SELECT id FROM sample').split('\n').at(-1), '42');
  assert.equal(sql("SELECT has_table_privilege('reader','sample','INSERT')"), 'f');
  exec('client', 'pg_dump', '-d', connection, '-t', 'sample', '-Fc', '--no-acl', '-f', '/tmp/test.dump');
  exec('client', 'pg_restore', '-h', 'recovery', '-U', 'postgres', '-d', 'postgres', '-e', '/tmp/test.dump');
  assert.equal(exec('recovery', 'psql', '-U', 'postgres', '-XAtc', 'SELECT id FROM sample'), '42');
  console.log('PASS remote DB', tls, 'reader restricted, synthetic table restored');
  exec('peer', 'node', '/probe.mjs', 'upload');
  const peer = compose('ps', '-q', 'peer');
  docker('exec', '-d', peer, 'sh', '-c', 'node /probe.mjs watch >/tmp/status');
  async function waitFor(marker) {
    for (let attempts = 0; attempts < 12; attempts++) {
      await delay(300);
      const status = exec('peer', 'cat', '/tmp/status');
      if (status.split('\n').includes(marker)) return;
    }
    throw new Error('Missing socket event ' + marker);
  }
  await waitFor('connected');
  const ids = compose('ps', '-q').split(/\r?\n/);
  console.log(docker('stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}} {{.CPUPerc}}', ...ids));
  const start = Date.now();
  compose('up', '-d', '--force-recreate', '--wait', '--wait-timeout', '30', 'service');
  await waitFor('disconnected');
  exec('peer', 'node', '/probe.mjs', 'verify');
  console.log('PASS upload boundary, restart disconnect, new socket and stored size. Recycle check ms', Date.now() - start);
});
