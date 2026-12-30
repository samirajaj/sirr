import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import handleRequest, { createApplication } from '../src/app.js';

test('real HTTP liveness, CORS and absent feature routes are truthful', async () => {
  const app = await createApplication('http://localhost:3000');
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const response = await fetch(`${base}/api/v1/health`, { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.deepEqual((await response.json()).capabilities, { messaging: false, endToEndEncryption: false });
    const otherOrigin = await fetch(`${base}/api/v1/health`, { headers: { Origin: 'https://unlisted.example' } });
    assert.equal(otherOrigin.headers.get('access-control-allow-origin'), null);
    assert.equal((await fetch(`${base}/api/v1/rooms`)).status, 404);
    assert.equal((await fetch(`${base}/api/v1/auth/login`, { method: 'POST' })).status, 404);
  } finally { await app.close(); }
});

test('Vercel entry point handles concurrent calls on a platform-owned listener', async () => {
  const server = createServer(handleRequest);
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const responses = await Promise.all([1, 2].map(() =>
      fetch(base + '/health', { headers: { Origin: 'http://localhost:3000' } })));
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
      assert.equal((await response.json()).service, 'sirr-api');
    }
    assert.equal((await fetch(base + '/rooms')).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
