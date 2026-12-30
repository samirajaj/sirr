import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { publicAssets, assetLoaders } from './public-assets.mjs';
import { withConversations } from '../docker/conversations.mjs';
import { sampleRenderers } from './sample-renderers.mjs';
import { loopbackTls } from './loopback-tls.mjs';
import { withTestProfile } from './browser-profile.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const bundle = await require('esbuild').build({
  stdin: { loader: 'tsx', resolveDir: resolve('apps/web'), contents: `
    import { createRoot } from 'react-dom/client';
    import { VoiceComposer } from './components/voice-composer';
    import { VoicePlayer } from './components/voice-player';
    import { ManagedConversation } from './components/managed-conversation';
    import { voiceTransfer } from './components/voice-transfer';
    import { archivedVoice } from './components/voice-archive';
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
    window.receive = async ({ room, csrf, account, deviceId, replay }) => {
      const result = await fetch('/api/v1/conversations/' + room + '/messages', { cache: 'no-store' });
      const [item] = (await result.json()).messages;
      const scope = { account, device: deviceId, room, sequence: item.sequence, attachment: item.attachmentId };
      const open = archivedVoice(scope, replay ? async () => { throw Error('Expected archived entry'); } : device.openVoice);
      const transfer = voiceTransfer(room, csrf, device.sealVoice, open, 1_000_000);
      window.reloadVoice = async metadata => {
        const result = await transfer.load(item.attachmentId, metadata ?? item.ciphertext, new AbortController().signal);
        return result.error ?? result.audio.size;
      };
      root.render(<VoicePlayer locale="en" scope={room + item.attachmentId}
        loadVerified={signal => transfer.load(item.attachmentId, item.ciphertext, signal)} />);
      return item.attachmentId;
    };
  ` },
  jsx: 'automatic', write: false, bundle: true, outdir: 'unused',
  plugins: [publicAssets], loader: assetLoaders,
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
  try { await withTestProfile(async restart => {
    const room = member.room;
    const setup = async (actor, context, replay = false) => {
      // Only this local context accepts the disposable self-signed certificate.
      const page = context ? await context.newPage()
        : await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 360, height: 680 } });
      page.setDefaultTimeout(8000);
      await page.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.continue() : route.abort());
      await page.context().addCookies([{ name: '__Host-sirr', value: actor.cookie.split('=')[1],
        url: origin + '/', secure: true, httpOnly: true, sameSite: 'Strict' }]);
      await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
      await page.goto(origin);
      await page.addStyleTag({ content: output('.css') });
      await page.addScriptTag({ content: output('.js') });
      const credential = replay ? null : await page.evaluate(name => window.device.init(name), actor.verified.deviceId);
      return { page, credential };
    };
    const sender = await setup(member);
    const receiver = await setup(admin, await restart());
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
    const account = { room, csrf: admin.csrf, account: admin.id, deviceId: admin.verified.deviceId };
    const id = await receiver.page.evaluate(value => window.receive(value), account);
    const file = 'conversations/' + room + '/attachments/' + id + '/content';
    const third = await setup(other);
    assert.equal(await third.page.evaluate(async file => (await fetch('/api/v1/' + file)).status, file), 404);
    const play = async () => {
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
      const { rows: [stored] } = await pool.query(
        'SELECT octet_length(ciphertext) AS size FROM managed.objects WHERE id=$1', [id]);
      assert.ok(stored.size > 0 && stored.size <= 1_000_000);
      return { scenario: 'receiver-playback', wireBytes: stored.size };
    };
    if (process.argv.includes('--measure-receiver')) {
      await sampleRenderers(receiver.page.context().browser(), play);
    } else await play();
    const audioHash = p => p.evaluate(async () => {
      const audio = document.querySelector('audio');
      const bytes = await (await fetch(audio.src)).arrayBuffer();
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))];
    });
    const expected = await audioHash(receiver.page);
    await third.page.close();
    await sender.page.close();
    const reopened = await setup(admin, await restart(), true);
    const playback = reopened.page;
    assert.equal(await playback.evaluate(value => window.receive(value), { ...account, replay: true }), id);
    await playback.getByRole('button', { name: 'Load voice message' }).click();
    await playback.locator('audio').waitFor();
    assert.deepEqual(await audioHash(playback), expected);
    assert.equal(await playback.evaluate(() => window.reloadVoice('changed')), 'corrupt');
    await pool.query('SELECT managed.reset_lineage($1,1)', [admin.id]);
    assert.equal(await playback.evaluate(() => window.reloadVoice()), 'denied');
    console.log('PASS voice exchange, cancellation, retry, seek, profile restart, envelope binding and revocation', browser.version());
  });
  } finally { await browser.close(); }
}, [], tls);
