import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Use the isolated test dependencies documented in docs/experiments/BROWSER_MEDIA.md.
const require = createRequire(resolve('.local/sirr-m0/package.json'));
const { chromium } = require('playwright');
const bundle = await require('esbuild').build({
  stdin: {
    loader: 'tsx', resolveDir: resolve('apps/web'),
    contents: `
      import { createRoot } from 'react-dom/client';
      import { VoiceComposer } from './components/voice-composer';
      import './app/globals.css';
      const root = createRoot(document.getElementById('root'));
      window.calls = 0;
      window.mount = (locale, maxPlaintextBytes = 4900000) => root.render(
        <VoiceComposer key={locale + maxPlaintextBytes} locale={locale} maxPlaintextBytes={maxPlaintextBytes}
          sendEncrypted={async blob => {
            if (!blob.size) throw new Error('empty');
            window.calls++;
            if (window.calls === 1) throw new Error('synthetic transfer failure');
            return 'sent';
          }} />
      );
    `,
  },
  jsx: 'automatic', write: false, bundle: true, outdir: 'unused',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const output = ext => bundle.outputFiles.find(file => file.path.endsWith(ext)).text;
const browser = await chromium.launch({
  channel: process.env.SIRR_TEST_BROWSER ?? 'chrome',
  args: ['--use-fake-device-for-media-stream', '--renderer-process-limit=1'],
});
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.setDefaultTimeout(5000);
  const origin = 'http://127.0.0.1';
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html',
    body: '<main id="root" style="margin:16px"></main>' }));
  await page.goto(origin);
  await page.addStyleTag({ content: output('.css') });
  await page.addScriptTag({ content: output('.js') });
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const calls = () => page.evaluate(() => window.calls);
  await page.context().grantPermissions([], { origin });
  await page.evaluate(() => window.mount('en'));
  await press('Record voice message');
  await page.getByText(/Allow microphone/).waitFor();
  await page.context().grantPermissions(['microphone'], { origin });
  await press('Record voice message');
  await page.getByText('Recording', { exact: true }).waitFor();
  await press('Cancel');
  assert.equal(await calls(), 0);
  await page.evaluate(() => window.mount('ar', 1));
  await press('تسجيل رسالة صوتية');
  await page.getByText(/يتجاوز التسجيل/).waitFor();
  assert.equal(await calls(), 0);
  await page.evaluate(() => window.mount('ar'));
  for (const cancel of [true, false]) {
    await press('تسجيل رسالة صوتية');
    await page.getByText('0:01', { exact: true }).waitFor();
    await press('إيقاف');
    await page.locator('audio').waitFor();
    assert.equal(await page.locator('section').getAttribute('dir'), 'rtl');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const send = await page.getByRole('button', { name: 'إرسال' }).boundingBox();
    const cancelButton = await page.getByRole('button', { name: 'إلغاء' }).boundingBox();
    assert.equal(send.y, cancelButton.y);
    if (process.env.SIRR_SCREENSHOT) await page.screenshot({ path: '.local/sirr-m0/voice-preview.png' });
    if (cancel) await press('إلغاء');
    assert.equal(await calls(), 0);
  }
  await press('إرسال');
  await page.getByText(/تعذّر إرسال/).waitFor();
  await press('إرسال');
  await page.getByText('تسجيل رسالة صوتية').first().waitFor();
  assert.equal(await calls(), 2);
  console.log('PASS permission, duration, cancellation, quota, RTL preview and send retry in', browser.version());
} finally {
  await browser.close();
}
