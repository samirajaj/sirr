import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseConfig, DatabaseReadiness } from '../src/database.js';
import { createApplication } from '../src/app.js';

const url = 'postgresql://test:p%40ss%23%2B@db.example.invalid:5432/dev?sslmode=require&channel_binding=require';

test('remote database connections verify TLS, ignore unsafe overrides and preserve escaped credentials', () => {
  const config = databaseConfig(url + '&sslrootcert=bad&host=other.example.invalid');
  assert.equal(config.host, 'db.example.invalid');
  assert.equal(config.database, 'dev');
  assert.equal(config.password, 'p@ss#+');
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(config.enableChannelBinding, true);
  assert.throws(() => databaseConfig(url.replace('require', 'disable')), /Invalid database configuration/);
  assert.throws(() => databaseConfig('https://db.example.invalid'));
  assert.throws(() => databaseConfig('postgres://test@db.example.invalid/dev'));
  assert.equal(databaseConfig('postgresql://test:test@127.0.0.1:5345/test?sslmode=disable').ssl, false);
});

test('one bounded pool shares concurrent checks and recovers after failure without exposing driver errors', async () => {
  let now = 0, calls = 0, opens = 0, closed = 0;
  const db = new DatabaseReadiness(url, config => {
    opens++;
    assert.equal(config.max, 2);
    assert.ok(config.connectionTimeoutMillis && config.query_timeout);
    return {
      async check() {
        calls++;
        if (calls === 1) throw Error(url);
        return true;
      },
      async end() { closed++; },
    };
  }, () => now);
  assert.deepEqual(await Promise.all([db.check(), db.check()]), ['unavailable', 'unavailable']);
  now = 4999;
  assert.equal(await db.check(), 'unavailable');
  assert.equal(calls, 1);
  now = 5000;
  assert.equal(await db.check(), 'ready');
  now = 34999;
  assert.equal(await db.check(), 'ready');
  assert.equal(calls, 2);
  now++;
  assert.equal(await db.check(), 'ready');
  assert.equal(calls, 3);
  assert.equal(opens, 1);
  await db.onModuleDestroy();
  assert.equal(closed, 1);
});

test('readiness failure leaves HTTP liveness intact and returns only the public status', async () => {
  const previous = process.env['DATABASE_URL'];
  try {
    for (const [value, expected] of [['', 'unconfigured'], ['not-a-url-private-marker', 'unavailable']] as const) {
      process.env['DATABASE_URL'] = value;
      const app = await createApplication();
      try {
        await app.listen(0, '127.0.0.1');
        const base = (await app.getUrl()) + '/api/v1';
        const response = await fetch(base + '/ready');
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('x-robots-tag'), 'noindex');
        assert.deepEqual(await response.json(), { service: 'sirr-api', database: expected });
        assert.equal((await fetch(base + '/health')).status, 200);
      } finally { await app.close(); }
    }
  } finally {
    if (previous === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = previous;
  }
});

test('a successful probe reports its status through Nest without exposing configuration', async () => {
  const app = await createApplication('http://127.0.0.1:3000');
  try {
    const probe = app.get(DatabaseReadiness);
    probe.check = async () => 'ready';
    await app.listen(0, '127.0.0.1');
    const response = await fetch((await app.getUrl()) + '/api/v1/ready', {
      headers: { Origin: 'http://127.0.0.1:3000' },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:3000');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { service: 'sirr-api', database: 'ready' });
  } finally { await app.close(); }
});
