import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { withProject } from '../docker/probe.mjs';
import { loopbackTls } from './loopback-tls.mjs';
import { TemporaryRooms } from '../../apps/server/dist/temporary/rooms.js';
import { listenForRooms } from '../../apps/server/dist/temporary/sockets.js';

const require = createRequire(resolve('.local/sirr-m0/package.json'));

async function bundleApp() {
  const bundle = await require('esbuild').build({
    stdin: { loader: 'tsx', resolveDir: resolve('apps/web'), contents: `
      import { createRoot } from 'react-dom/client';
      import { LocalRooms } from './components/local-rooms';
      import * as device from '../../scripts/spikes/device.mjs';
      createRoot(document.querySelector('main')).render(
        <LocalRooms locale={document.documentElement.lang} device={device} />
      );
    ` },
    jsx: 'automatic', write: false, bundle: true, minify: true, outdir: 'unused',
    nodePaths: [resolve('.local/sirr-m0/node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
    external: ['/fonts/*', '@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem',
      '@hpke/hybridkem-x-wing', '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
  });
  const assets = new Map();
  for (const [ext, type] of [['js', 'text/javascript'], ['css', 'text/css']]) {
    assets.set('/rooms.' + ext, { type, bytes: bundle.outputFiles.find(f => f.path.endsWith('.' + ext)).contents });
  }
  for (const lang of ['en', 'ar']) {
    const ar = lang === 'ar';
    const html = '<!doctype html><html lang="' + lang + '" dir="' + (ar ? 'rtl' : 'ltr') + '">' +
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + (ar ? 'سرّ — غرفة مؤقتة' : 'sirr — Temporary room') + '</title>' +
      '<link rel="icon" href="/symbol.svg"><link rel="stylesheet" href="/rooms.css">' +
      '<main></main><script src="/rooms.js"></script></html>';
    assets.set('/' + lang, { type: 'text/html; charset=utf-8', bytes: Buffer.from(html) });
  }
  assets.set('/', assets.get('/ar'));
  for (const name of ['ar', 'en', 'symbol', 'ar-dark', 'en-dark']) {
    assets.set('/' + name + '.svg', { type: 'image/svg+xml', bytes: await readFile('apps/web/public/brand/' + name + '.svg') });
  }
  for (const face of ['geist-latin-wght', 'geist-mono-latin-wght', 'ibm-plex-sans-arabic-arabic-400',
    'ibm-plex-sans-arabic-arabic-700']) {
    const path = '/fonts/' + face + '.woff2';
    assets.set(path, { type: 'font/woff2', bytes: await readFile('apps/web/public' + path) });
  }
  return assets;
}

// No environment-selected endpoints. Both ports come from this disposable
// Mailpit instance and only synthetic mailboxes are accepted.
export async function withLocalRoom(run) {
  const assets = await bundleApp();
  await withProject(new URL('../../compose.dev.yml', import.meta.url),
    { MAILPIT_SMTP_PORT: '0', MAILPIT_UI_PORT: '0' }, async compose => {
      compose('up', '-d', '--wait', '--wait-timeout', '45', 'mailpit');
      function port(service) {
        const match = /^127\.0\.0\.1:(\d+)$/.exec(compose('port', 'mailpit', service));
        if (!match) throw Error('Expected local mail only');
        return Number(match[1]);
      }
      const smtp = require('nodemailer').createTransport({
        host: '127.0.0.1', port: port('1025'), ignoreTLS: true, connectionTimeout: 3000, socketTimeout: 5000,
      });
      const rooms = new TemporaryRooms(async (to, code, signal) => {
        if (!to.toLowerCase().endsWith('@example.invalid')) throw Error('Synthetic addresses only');
        signal.throwIfAborted();
        await smtp.sendMail({ from: 'test@example.invalid', to, subject: 'Verification', text: 'Code ' + code });
      });
      const gateway = await listenForRooms(rooms, loopbackTls(), assets);
      try { await run(gateway.origin, 'http://127.0.0.1:' + port('8025')); }
      finally { await gateway.close(); smtp.close(); }
    });
}

if (import.meta.main) {
  await withLocalRoom(async (origin, inbox) => {
    console.log('Local trial only. Use synthetic data and separate browser tabs.');
    console.log(origin + '/ar', origin + '/en', 'Mailpit', inbox);
    await new Promise(resolve => {
      const timeout = setTimeout(resolve, 55 * 60_000);
      const stop = () => { clearTimeout(timeout); resolve(); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  });
}
