import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

// Measure only renderer processes owned by the isolated test browser. Abort
// the measurement if the process set changes or the sampler ends too early.
export async function sampleRenderers(browser, run) {
  if (process.platform !== 'win32') throw Error('Windows renderer sampling requires Windows');
  const cdp = await browser.newBrowserCDPSession();
  const rendererIds = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo
    .filter(p => p.type === 'renderer').map(p => p.id).sort((a, b) => a - b);
  const ids = await rendererIds();
  assert.ok(ids.length && ids.every(id => Number.isSafeInteger(id) && id > 0));
  const sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [
    '$ErrorActionPreference = "Stop"',
    '$renderers = Get-Process -Id ([int[]]($env:SIRR_RENDERERS.Split(",")))',
    'foreach ($i in 1..1200) {',
    '  $total = [long]0',
    '  foreach ($process in $renderers) { $process.Refresh(); $total += $process.WorkingSet64 }',
    '  [Console]::WriteLine($total)',
    '  Start-Sleep -Milliseconds 25',
    '}',
  ].join('\n')], { env: { ...process.env, SIRR_RENDERERS: ids.join(',') }, windowsHide: true });
  const readings = [];
  const lines = createInterface({ input: sampler.stdout });
  lines.on('line', value => readings.push(Number(value)));
  const exited = once(sampler, 'exit');
  try {
    await once(lines, 'line', { signal: AbortSignal.timeout(8000) });
    const details = await run();
    assert.deepEqual(await rendererIds(), ids);
    assert.ok(readings.length >= 10 && readings.every(n => Number.isSafeInteger(n) && n > 0));
    assert.equal(sampler.exitCode, null);
    const peak = Math.max(...readings);
    const additional = peak - readings[0];
    const report = { browser: browser.version(), renderers: ids.length, ...details,
      samples: readings.length, baseline: readings[0], peak, additional, withinTarget: additional <= 32 * 1024 * 1024 };
    console.log(JSON.stringify(report));
    return report;
  } finally {
    sampler.kill();
    lines.close();
    await exited;
    await cdp.detach();
  }
}
