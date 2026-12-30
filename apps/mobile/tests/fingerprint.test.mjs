import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import fingerprint from 'expo/fingerprint';

test('Expo discovers the app config and native dependencies', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { sources } = await fingerprint.createFingerprintAsync(root);
  assert.ok(sources.some(source => source.type === 'contents' && source.id === 'expoConfig'));
  for (const name of ['expo', 'react-native']) {
    assert.ok(sources.some(source => source.type === 'package' && source.name === name), name);
  }
});
