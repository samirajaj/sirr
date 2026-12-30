import { sampleRenderers } from './sample-renderers.mjs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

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
  await page.evaluate(async () => { await trial.roundTrip(new Uint8Array(128)); });
  await sampleRenderers(browser, async () => {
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
    return { wireBytes: sizes };
  });
} finally { await browser.close(); }
