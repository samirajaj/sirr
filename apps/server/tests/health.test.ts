import assert from 'node:assert/strict';
import test from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule, configureApplication } from '../src/app.js';

test('real HTTP liveness, CORS and absent feature routes are truthful', async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  configureApplication(app, ['http://localhost:3000']);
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
