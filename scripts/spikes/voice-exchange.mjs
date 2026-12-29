import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { withConversations } from '../docker/conversations.mjs';
import { loopbackTls } from './loopback-tls.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const bundle = await require('esbuild').build({
  stdin: { loader: 'tsx', resolveDir: resolve('apps/web'), contents: `
    import { createRoot } from 'react-dom/client';
    import { VoiceComposer } from './components/voice-composer';
    import { VoicePlayer } from './components/voice-player';
    import { ManagedConversation } from './components/managed-conversation';
    import { voiceTransfer } from './components/voice-transfer';
    import * as device from '../../scripts/spikes/device.mjs';
    import './app/globals.css';
    window.device = device;
    const root = createRoot(document.querySelector('main'));
    window.compose = ({ room, csrf, formats, scope }) => {
      const transfer = voiceTransfer(room, csrf, device.sealVoice, device.openVoice);
      root.render(<ManagedConversation scope={scope} locale="ar">
        <VoiceComposer locale="ar" scope={scope} receiverFormats={formats}
          maxPlaintextBytes={4900000} sendEncrypted={transfer.sendEncrypted} />
      </ManagedConversation>);
    };
    window.receive = async ({ room, csrf }) => {
      const transfer = voiceTransfer(room, csrf, device.sealVoice, device.openVoice);
      const result = await fetch('/api/v1/conversations/' + room + '/messages', { cache: 'no-store' });
      const [item] = (await result.json()).messages;
      root.render(<VoicePlayer locale="en" scope={room + item.attachmentId}
        loadVerified={signal => transfer.load(item.attachmentId, item.ciphertext, signal)} />);
      return item.attachmentId;
    };
  ` },
  jsx: 'automatic', write: false, bundle: true, outdir: 'unused',
  nodePaths: [resolve('.local/sirr-m0/node_modules')],
  external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
    '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
  define: { 'process.env.NODE_ENV': '"production"' },
});
const output = ext => bundle.outputFiles.find(file => file.path.endsWith(ext)).text;
const tls = loopbackTls();
await withConversations(async ({ pool, admin, member, other, origin }) => {
  const browser = await require('playwright').chromium.launch({
    channel: process.env.SIRR_TEST_BROWSER ?? 'chrome',
    args: ['--use-fake-device-for-media-stream', '--renderer-process-limit=3'],
  });
  try {
    const room = member.room;
    const setup = async actor => {
      // Only this local context accepts the disposable self-signed certificate.
      const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 360, height: 680 } });
      page.setDefaultTimeout(8000);
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      await page.context().addCookies([{ name: '__Host-sirr', value: actor.cookie.split('=')[1],
        url: origin + '/', secure: true, httpOnly: true, sameSite: 'Strict' }]);
      await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
      await page.goto(origin);
      await page.addStyleTag({ content: output('.css') });
      await page.addScriptTag({ content: output('.js') });
      const credential = await page.evaluate(name => window.device.init(name), actor.verified.deviceId);
      return { page, credential };
    };
    const sender = await setup(member);
    const receiver = await setup(admin);
    const roster = [sender.credential, receiver.credential];
    const welcome = await sender.page.evaluate(data => window.device.create(data), { room, roster });
    await receiver.page.evaluate(data => window.device.join(data), { room, roster, welcome });
    const formats = await receiver.page.evaluate(() =>
      ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2']
        .filter(type => document.createElement('audio').canPlayType(type)));
    const page = sender.page;
    const statuses = [];
    page.on('response', response => { if (response.request().method() === 'POST') statuses.push(response.status()); });
    assert.ok((await page.context().cookies(origin)).some(item => item.name === '__Host-sirr'));
    await page.context().grantPermissions(['microphone'], { origin });
    const press = name => page.getByRole('button', { name, exact: true }).click();
    const mount = async (scope, allowed) => {
      await page.evaluate(options => window.compose(options), { room, csrf: member.csrf, scope, formats: allowed });
      await press('متابعة إلى المحادثة');
    };
    let uploads = 0;
    page.on('request', req => { if (req.url().endsWith('/uploads')) uploads++; });
    await mount('unsupported', []);
    await press('تسجيل رسالة صوتية');
    await page.getByText(/لا يدعم/).waitFor();
    await mount('first', formats);
    await press('تسجيل رسالة صوتية');
    await page.getByText('0:01', { exact: true }).waitFor();
    await press('إيقاف');
    await page.locator('audio').waitFor();
    await press('إلغاء');
    assert.equal(uploads, 0);
    await press('تسجيل رسالة صوتية');
    await page.getByText('0:01', { exact: true }).waitFor();
    await mount('second', formats);
    assert.equal(await page.locator('audio').count(), 0);
    assert.equal(uploads, 0);
    await press('تسجيل رسالة صوتية');
    await page.getByText('0:03', { exact: true }).waitFor();
    await press('إيقاف');
    await page.locator('audio').waitFor();
    // Lose the first commit response after it reaches the service.
    const path = 'conversations/' + room + '/messages';
    await page.evaluate(path => {
      const original = window.fetch;
      window.fetch = async (...args) => {
        const response = await original(...args);
        if (args[0] === '/api/v1/' + path && response.status === 201) {
          await response.arrayBuffer();
          window.fetch = original;
          throw new Error('Simulated response loss');
        }
        return response;
      };
    }, path);
    await press('إرسال');
    await page.getByText(/تعذّر إرسال/).waitFor();
    await press('إرسال');
    await page.getByRole('button', { name: 'تسجيل رسالة صوتية' }).waitFor();
    assert.equal(uploads, 1);
    assert.deepEqual(statuses, [201, 201, 200]);
    assert.equal((await pool.query('SELECT count(*) FROM managed.messages')).rows[0].count, '1');
    const id = await receiver.page.evaluate(value => window.receive(value), { room, csrf: admin.csrf });
    const file = 'conversations/' + room + '/attachments/' + id + '/content';
    const third = await setup(other);
    assert.equal(await third.page.evaluate(async file => (await fetch('/api/v1/' + file)).status, file), 404);
    await receiver.page.getByRole('button', { name: 'Load voice message' }).click();
    await receiver.page.locator('audio').evaluate(async audio => {
      audio.muted = true;
      await audio.play();
      await new Promise(resolve => setTimeout(resolve, 250));
      audio.pause();
      if (audio.currentTime <= 0) throw new Error('Playback stalled');
      audio.currentTime = 1.5;
    });
    await receiver.page.waitForFunction(() => {
      const audio = document.querySelector('audio');
      return audio.paused && !audio.seeking && Math.abs(audio.currentTime - 1.5) < 0.1;
    });
    console.log('PASS isolated sender and recipient, zero uploads on cancel, response loss, decryption, seek and foreign denial', browser.version());
  } finally { await browser.close(); }
}, [], tls);
