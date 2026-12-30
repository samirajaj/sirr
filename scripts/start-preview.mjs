import { spawn } from 'node:child_process';
import { access, cp } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const host = '127.0.0.1';
const webPort = Number(process.env.WEB_PORT ?? 3000);
const apiPort = Number(process.env.API_PORT ?? 3001);
if (webPort === apiPort || [webPort, apiPort].some(n => !Number.isInteger(n) || n < 1 || n > 65535)) {
  throw new Error('WEB_PORT and API_PORT must be distinct TCP port numbers');
}
const web = 'http://' + host + ':' + webPort;
const api = 'http://' + host + ':' + apiPort;
const standalone = resolve(root, 'apps/web/.next/standalone/apps/web');
const webEntry = resolve(standalone, 'server.js');
const apiEntry = resolve(root, 'apps/server/dist/main.js');
const assets = resolve(root, 'apps/web/.next/static');
try {
  await Promise.all([webEntry, apiEntry, assets].map(file => access(file)));
} catch {
  throw new Error('Run pnpm build before starting the local production build');
}
await cp(assets, resolve(standalone, '.next/static'), { recursive: true });
await cp(resolve(root, 'apps/web/public'), resolve(standalone, 'public'), { recursive: true });
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop(0));

function start(file, env) {
  const child = spawn(process.execPath, [file], {
    cwd: root, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', ...env },
  });
  children.add(child);
  child.once('error', () => stop(1));
  child.once('exit', () => { children.delete(child); stop(1); });
}
try {
  start(apiEntry, { HOST: host, PORT: String(apiPort), CORS_ORIGINS: web });
  start(webEntry, { HOSTNAME: host, PORT: String(webPort), SIRR_PUBLIC_API_URL: api });
  for (let i = 0; i < 80 && !stopping; i++) {
    await delay(250);
    const ready = await Promise.all([web + '/api/runtime', api + '/api/v1/health'].map(async url => {
      try {
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        return response.ok;
      } catch { return false; }
    }));
    if (ready.every(Boolean)) break;
    if (i === 79) throw new Error('Preview readiness deadline exceeded');
  }
  if (!stopping) {
    await import('./check-preview.mjs');
    console.log('Arabic', web + '/ar');
    console.log('English', web + '/en');
    if (process.argv.includes('--check')) stop(0);
  }
} catch (error) {
  stop(1);
  throw error;
}
