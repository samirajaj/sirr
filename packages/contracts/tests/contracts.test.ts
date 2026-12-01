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
});

test('public endpoints reject credentials and unsafe URL components', () => {
  for (const value of ['javascript:alert(1)', 'https://user:secret@example.org', 'https://example.org/private', 'https://example.org?token=secret', 'https://example.org#secret']) {
    assert.throws(() => createPublicRuntimeConfig(value));
  }
});
