import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const portProbe = createServer().listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const { port } = portProbe.address();
await new Promise(resolve => portProbe.close(resolve));

for (const value of ['https://one.example.org', 'https://two.example.org:8443', 'invalid-marker']) {
  const child = spawn(process.execPath, ['.next/standalone/apps/web/server.js'], {
    cwd: new URL('../apps/web/', import.meta.url), stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, HOSTNAME: '127.0.0.1', PORT: String(port), NEXT_TELEMETRY_DISABLED: '1', SIRR_PUBLIC_API_URL: value, PRIVATE_TEST_VALUE: 'never-return-this' },
  });
  try {
    let response;
    for (let i = 0; i < 80 && !response; i++) {
      assert.equal(child.exitCode, null, 'Web server exited before readiness');
      await delay(250);
      response = await fetch('http://127.0.0.1:' + port + '/api/runtime', { signal: AbortSignal.timeout(3000) }).catch(() => null);
    }
    assert.ok(response, 'Web server did not become ready');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const body = await response.json();
    if (value.startsWith('https:')) {
      assert.equal(response.status, 200);
      assert.deepEqual(body, { appName: 'Sirr', stage: 'foundation', apiBaseUrl: value });
    } else {
      assert.equal(response.status, 503);
      assert.deepEqual(body, { code: 'CONFIG_UNAVAILABLE' });
    }
  } finally {
    if (child.exitCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
  }
}
console.log('PASS one Next build, two public origins and one rejected value');
