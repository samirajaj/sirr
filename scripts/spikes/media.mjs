import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve('.local/sirr-m0');
const require = createRequire(resolve(root, 'package.json'));
const { chromium } = require('playwright');
const bundle = await require('esbuild').build({
  entryPoints: [fileURLToPath(new URL('media-browser.mjs', import.meta.url))],
  nodePaths: [resolve(root, 'node_modules')],
  bundle: true, write: false, format: 'iife', platform: 'browser',
  external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
    '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
});
const browser = await chromium.launch({
  channel: process.env.SIRR_TEST_BROWSER ?? 'chrome',
  args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--renderer-process-limit=1'],
});
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ body: '<html lang="en"></html>', contentType: 'text/html' }));
  const origin = 'http://127.0.0.1';
  await page.goto(origin);
  await page.context().grantPermissions([], { origin });
  const denial = await page.evaluate(async () => {
    try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return e.name; }
  });
  assert.equal(denial, 'NotAllowedError');
  await page.context().grantPermissions(['microphone'], { origin });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const results = await page.evaluate(() => Promise.race([
    window.runProbe(), new Promise((_, reject) => setTimeout(() => reject(new Error('Trial timeout')), 45000)),
  ]));
  console.log({ version: browser.version(), denial, results });
} finally {
  await browser.close();
}
