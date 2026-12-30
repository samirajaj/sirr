import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { publicAssets, assetLoaders } from './public-assets.mjs';
import { withProject } from '../docker/probe.mjs';
import { listenForCreation } from '../../apps/server/dist/temporary/http.js';
import { TemporaryRooms } from '../../apps/server/dist/temporary/rooms.js';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const mailbox = 'guest@example.invalid';

if (process.send) {
  const smtp = require('nodemailer').createTransport({
    host: '127.0.0.1', port: Number(process.argv[2]), ignoreTLS: true, connectionTimeout: 3000, socketTimeout: 5000,
  });
  const rooms = new TemporaryRooms(async (to, code, signal) => {
    assert.equal(to, mailbox);
    signal.throwIfAborted();
    await smtp.sendMail({ from: 'test@example.invalid', to, subject: 'Verification', text: 'Code ' + code });
  });
  const { origin, server } = await listenForCreation(rooms);
  process.once('disconnect', () => server.close());
  process.send(origin);
} else {
  const bundle = await require('esbuild').build({
    stdin: { loader: 'tsx', resolveDir: resolve('apps/web'), contents: `
      import { createRoot } from 'react-dom/client';
      import { RoomCreator } from './components/room-creator';
      import './app/globals.css';
      const root = createRoot(document.querySelector('main'));
      window.mount = locale => root.render(<RoomCreator key={locale} locale={locale} />);
    ` },
    jsx: 'automatic', write: false, bundle: true, outdir: 'unused',
    plugins: [publicAssets], loader: assetLoaders,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const output = ext => bundle.outputFiles.find(file => file.path.endsWith(ext)).text;
  await withProject(new URL('../../compose.dev.yml', import.meta.url),
    { MAILPIT_SMTP_PORT: '0', MAILPIT_UI_PORT: '0' }, async compose => {
      compose('up', '-d', '--wait', '--wait-timeout', '45', 'mailpit');
      const port = key => {
        const address = compose('port', 'mailpit', key);
        assert.match(address, /^127\.0\.0\.1:\d+$/);
        return address.split(':')[1];
      };
      const inbox = 'http://127.0.0.1:' + port('8025') + '/api/v1/';
      const browser = await require('playwright').chromium.launch({
        channel: 'chrome', args: ['--renderer-process-limit=1'],
      });
      const child = fork(new URL(import.meta.url), [port('1025')], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
      const logs = [];
      child.stdout.on('data', chunk => logs.push(chunk));
      child.stderr.on('data', chunk => logs.push(chunk));
      const closed = once(child, 'exit');
      try {
        const [origin] = await once(child, 'message', { signal: AbortSignal.timeout(8000) });
        const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
        page.setDefaultTimeout(6000);
        await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
        await page.goto(origin);
        const post = async (path, data, status) => {
          const result = await page.evaluate(async ({ path, data }) => {
            const response = await fetch('/api/v1/' + path, {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
            });
            return [response.status, await response.text()];
          }, { path, data });
          assert.equal(result[0], status);
          return result[1] && JSON.parse(result[1]);
        };
        await page.addStyleTag({ content: output('.css') });
        await page.addScriptTag({ content: output('.js') });
        await page.evaluate(() => window.mount('ar'));
        const press = name => page.getByRole('button', { name, exact: true }).click();
        const result = async path => (await page.waitForResponse(origin + '/api/v1/' + path)).json();
        await page.locator('[name=mailbox]').fill(mailbox);
        const challengeResult = result('verification/challenges');
        await press('إرسال رمز التحقّق');
        const { challenge } = await challengeResult;
        const list = await (await fetch(inbox + 'messages')).json();
        assert.equal(list.total, 1);
        const mail = await (await fetch(inbox + 'message/' + list.messages[0].ID)).json();
        const code = /^Code (\d{8})$/.exec(mail.Text.trim())?.[1];
        assert.ok(code);
        await page.locator('[name=code]').fill(code);
        await page.locator('[name=minutes]').fill('5');
        const grantResult = result('verification/grants');
        const created = result('rooms');
        await press('إنشاء الغرفة');
        const { grant } = await grantResult;
        const room = await created;
        assert.equal(await page.locator('textarea').inputValue(), room.id + '.' + room.invitation);
        assert.equal(room.lifetimeMs, 300000);
        assert.equal(await page.locator('section').getAttribute('dir'), 'rtl');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.ok(!(await page.content()).includes(room.owner));
        const end = 'rooms/' + room.id + '/end';
        await post(end, { owner: room.invitation }, 403);
        await press('إنهاء الغرفة');
        await page.getByText('انتهت الغرفة.').waitFor();
        assert.equal(await page.locator('textarea').count(), 0);
        await post(end, { owner: room.owner }, 410);
        compose('stop', 'mailpit');
        await page.evaluate(() => window.mount('en'));
        await page.locator('[name=mailbox]').fill(mailbox);
        await press('Email a code');
        await page.getByText(/could not send the verification email/).waitFor();
        assert.equal(await page.locator('[name=code]').count(), 0);
        child.disconnect();
        assert.equal((await Promise.race([closed, new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Worker exit timeout')), 8000).unref())]))[0], 0);
        for (const item of [room.id, room.invitation, room.owner, challenge, grant]) {
          assert.ok(!JSON.stringify(mail).includes(item), 'Room credential in mail');
        }
        assert.equal(logs.length, 0, 'Worker emitted diagnostic output');
        console.log('PASS Chrome, local SMTP, separate capabilities, mail outage and silent worker');
      } finally {
        if (child.connected) child.disconnect();
        if (child.exitCode === null) child.kill();
        await browser.close();
      }
    });
}
