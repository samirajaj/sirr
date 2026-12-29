import assert from 'node:assert/strict';
import test from 'node:test';
import { createHealthResponse, createPublicRuntimeConfig, isHealthResponse } from '../src/index.js';

test('liveness response does not advertise unimplemented messaging or encryption', () => {
  assert.equal(isHealthResponse(createHealthResponse()), true);
  assert.equal(isHealthResponse({ ...createHealthResponse(), capabilities: { messaging: true, endToEndEncryption: true } }), false);
});

test('public configuration exposes only the explicit allowlist and remains environment-independent', () => {
  assert.deepEqual(Object.keys(createPublicRuntimeConfig()).sort(), ['apiBaseUrl', 'appName', 'stage']);
  assert.equal(createPublicRuntimeConfig('https://chat.example.org:8443/').apiBaseUrl, 'https://chat.example.org:8443');
  assert.equal(createPublicRuntimeConfig('http://[::1]:3001').apiBaseUrl, 'http://[::1]:3001');
  assert.equal(createPublicRuntimeConfig('http://127.0.0.1:3001').apiBaseUrl, 'http://127.0.0.1:3001');
});

test('public endpoints reject credentials and unsafe URL components', () => {
  for (const value of ['http://example.org', 'http://localhost.example.org', 'https://example.org/a/..',
    'https://example.org?', 'https://example.org#', 'https://example.org\\private', 'invalid-marker']) {
    assert.throws(() => createPublicRuntimeConfig(value), { message: /^SIRR_PUBLIC_API_URL must be an HTTPS origin or a loopback HTTP origin$/ });
  }
  for (const value of ['javascript:alert(1)', 'https://user:secret@example.org', 'https://example.org/private', 'https://example.org?token=secret', 'https://example.org#secret']) {
    assert.throws(() => createPublicRuntimeConfig(value));
  }
});
