import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve('.local/sirr-m0');
const require = createRequire(resolve(root, 'package.json'));
const { chromium } = require('playwright');
const entry = fileURLToPath(new URL('media-browser.mjs', import.meta.url));
const bundle = await require('esbuild').build({
  entryPoints: [entry], globalName: 'trial',
  nodePaths: [resolve(root, 'node_modules')],
  bundle: true, write: false, format: 'iife', platform: 'browser',
  external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
    '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
});
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    '--renderer-process-limit=1', '--enable-precise-memory-info', '--js-flags=--max-old-space-size=128'],
});
try {
  const page = await browser.newPage();
  page.on('console', message => {
    if (message.text().startsWith('trial ')) console.log(message.text());
  });
  await page.route('**/*', route => route.fulfill({ body: '<html lang="en"></html>', contentType: 'text/html' }));
  const origin = 'http://127.0.0.1';
  await page.goto(origin);
  await page.context().grantPermissions(['microphone'], { origin });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  console.log('Chrome', browser.version(), 'synthetic trial started', new Date().toISOString());
  const timeout = setTimeout(() => browser.close(), 660_000);
  try {
    console.log(await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = 'audio/webm;codecs=opus';
      const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
      const chunks = [];
      let size = 0;
      const heap = () => performance.memory.usedJSHeapSize;
      const baseline = heap();
      let peak = baseline;
      const sample = () => { peak = Math.max(peak, heap()); };
      const timer = setInterval(sample, 100);
      const ended = new Promise((resolve, reject) => {
        recorder.onerror = () => reject(new Error('Recorder error'));
        recorder.ondataavailable = event => {
          size += event.data.size;
          if (size > 5_000_000) return reject(new Error('Trial size exceeded'));
          chunks.push(event.data);
        };
        recorder.onstop = resolve;
      });
      const started = performance.now();
      recorder.start(1000);
      const progress = setInterval(() => console.log('trial elapsed seconds', Math.round((performance.now() - started) / 1000), 'bytes', size), 60_000);
      setTimeout(() => recorder.stop(), 600_000);
      await ended;
      clearInterval(progress);
      stream.getTracks().forEach(track => track.stop());
      const elapsedMs = Math.round(performance.now() - started);
      const blob = new Blob(chunks, { type });
      chunks.length = 0;
      const original = new Uint8Array(await blob.arrayBuffer());
      sample();
      const { data, wireBytes } = await trial.roundTrip(original);
      sample();
      const url = URL.createObjectURL(new Blob([data], { type }));
      const audio = new Audio(url);
      audio.muted = true;
      const seeks = [];
      try {
        await audio.play();
        await new Promise(resolve => setTimeout(resolve, 300));
        audio.pause();
        for (const target of [150, 540]) {
          const seek = new Promise(resolve => audio.addEventListener('seeked', resolve, { once: true }));
          audio.currentTime = target;
          await Promise.race([seek, new Promise(resolve => setTimeout(resolve, 5000))]);
          seeks.push({ target, reached: !audio.seeking && Math.abs(audio.currentTime - target) < 0.25 });
        }
      } finally {
        URL.revokeObjectURL(url);
        clearInterval(timer);
      }
      sample();
      return { elapsedMs, size, wireBytes, baseline, peak, heapIncrease: peak - baseline, seeks };
    }));
  } finally { clearTimeout(timeout); }
} finally { await browser.close(); }
