import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve('.local/sirr-m0/browsers');
const { chromium, firefox, webkit } = require('playwright');
const engines = { chrome: [chromium, { channel: 'chrome' }], firefox: [firefox, {}], webkit: [webkit, {}] };
const clips = [];
const formats = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2'];

// One browser at a time. The source is a short synthesized test signal.
// No physical microphone, network transfer or recording files are involved.
async function run(engine, action) {
  const [type, options] = engines[engine];
  const browser = await type.launch(options);
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<button>Start</button>' }));
    await page.goto('http://127.0.0.1/');
    await page.locator('button').click();
    console.log(engine, browser.version());
    await action(page);
  } finally { await browser.close(); }
}

for (const engine of Object.keys(engines)) {
  await run(engine, async page => {
    for (const type of formats) {
      try {
        const sample = await page.evaluate(async type => {
          if (!window.MediaRecorder?.isTypeSupported(type)) return null;
          const context = new AudioContext();
          const source = context.createOscillator();
          const output = context.createMediaStreamDestination();
          try {
            await Promise.race([context.resume(), new Promise((_, reject) => setTimeout(() => reject(new Error('resume')), 2500))]);
            source.connect(output);
            source.start();
            const recording = new MediaRecorder(output.stream, { mimeType: type, audioBitsPerSecond: 32000 });
            const parts = [];
            const finished = new Promise((resolve, reject) => {
              recording.ondataavailable = event => parts.push(event.data);
              recording.onstop = resolve;
              recording.onerror = () => reject(new Error('recorder'));
            });
            recording.start();
            await new Promise(resolve => setTimeout(resolve, 2000));
            recording.stop();
            await Promise.race([finished, new Promise((_, reject) => setTimeout(() => reject(new Error('finish')), 2500))]);
            const data = new Uint8Array(await new Blob(parts).arrayBuffer());
            if (data.length === 0 || data.length > 500_000) throw new Error('unexpected size');
            return { mime: recording.mimeType, data: btoa(Array.from(data, n => String.fromCharCode(n)).join('')) };
          } finally {
            source.disconnect();
            output.stream.getTracks().forEach(track => track.stop());
            await context.close();
          }
        }, type);
        if (sample) clips.push({ engine, ...sample });
        console.log('capture', type, sample ? sample.mime : 'unsupported');
      } catch { console.log('capture', type, 'failed'); }
    }
  });
}
if (!clips.length) throw new Error('No usable capture');
for (const engine of Object.keys(engines)) {
  await run(engine, async page => {
    for (const clip of clips) {
      const abort = new AbortController();
      try {
        const result = await Promise.race([
          page.evaluate(async ({ mime, data }) => {
            const body = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: mime });
            const url = URL.createObjectURL(body);
            const audio = new Audio(url);
            audio.muted = true;
            try {
              await audio.play();
              await new Promise(resolve => setTimeout(resolve, 300));
              audio.pause();
              if (audio.currentTime <= 0) return 'stalled';
              const seek = new Promise(resolve => audio.addEventListener('seeked', resolve, { once: true }));
              audio.currentTime = 0.75;
              await seek;
              return Math.abs(audio.currentTime - 0.75) < 0.1 ? 'pass' : 'seek failed';
            } catch (error) { return error.name; }
            finally { audio.pause(); URL.revokeObjectURL(url); }
          }, clip),
          delay(4000, 'timeout', { signal: abort.signal }),
        ]);
        console.log('play', clip.engine, clip.mime, '->', engine, result);
      } finally { abort.abort(); }
    }
  });
}
