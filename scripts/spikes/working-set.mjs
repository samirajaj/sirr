import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const bundle = await require('esbuild').build({
  entryPoints: ['scripts/spikes/media-browser.mjs'], bundle: true, write: false, globalName: 'trial',
  nodePaths: [resolve('.local/sirr-m0/node_modules')],
  external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
    '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
});
const browser = await require('playwright').chromium.launch({ channel: process.env.SIRR_TEST_BROWSER ?? 'chrome',
  args: ['--renderer-process-limit=1', '--js-flags=--max-old-space-size=64'] });
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
  await page.goto('http://127.0.0.1');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const cdp = await browser.newBrowserCDPSession();
  const rendererIds = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo
    .filter(p => p.type === 'renderer').map(p => p.id).sort();
  await page.evaluate(async () => { await trial.roundTrip(new Uint8Array(128)); });
  const ids = await rendererIds();
  assert.ok(ids.length && ids.every(Number.isSafeInteger));
  // Restrict working-set sampling to renderers in this browser instance.
  const sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [
    '$ErrorActionPreference = "Stop"',
    '$renderers = Get-Process -Id ([int[]]($env:SIRR_RENDERERS.Split(",")))',
    'foreach ($i in 1..600) {',
    '  $total = [long]0',
    '  foreach ($process in $renderers) { $process.Refresh(); $total += $process.WorkingSet64 }',
    '  [Console]::WriteLine($total)',
    '  Start-Sleep -Milliseconds 25',
    '}',
  ].join('\n')], { env: { ...process.env, SIRR_RENDERERS: ids.join(',') }, windowsHide: true });
  const readings = [];
  const lines = createInterface({ input: sampler.stdout });
  lines.on('line', value => readings.push(Number(value)));
  try {
    await once(lines, 'line', { signal: AbortSignal.timeout(8000) });
    const sizes = await page.evaluate(async limits => {
      const results = [];
      for (const size of limits) {
        const original = new Uint8Array(size);
        original.fill(91);
        const { wireBytes } = await trial.roundTrip(original);
        results.push(wireBytes);
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      return results;
    }, process.argv.includes('--small') ? [1_000_000] : [1_000_000, 2_500_000, 4_990_000]);
    assert.deepEqual(await rendererIds(), ids);
    assert.ok(readings.length >= 10 && readings.every(n => n > 0));
    const peak = Math.max(...readings);
    console.log({ browser: browser.version(), renderers: ids.length, wireBytes: sizes, samples: readings.length,
      baseline: readings[0], peak, additional: peak - readings[0], withinTarget: peak - readings[0] <= 32 * 1024 * 1024 });
  } finally { sampler.kill(); lines.close(); }
} finally { await browser.close(); }
