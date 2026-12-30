import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { listenManaged } from '../../../apps/server/dist/managed/gateway.js';
import { ManagedSessions } from '../../../apps/server/dist/managed/sessions.js';
import { withTestDatabase } from '../../docker/conversations.mjs';
import { loopbackTls } from '../loopback-tls.mjs';
import { publicAssets, assetLoaders } from '../public-assets.mjs';
import { directory, username, verifier } from './directory.mjs';
import { pairing } from './pairing.mjs';

const require = createRequire(resolve('.local/sirr-m0/package.json'));
const webauthn = require('@simplewebauthn/server');
const random = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest();
const deny = () => { throw Error('DENIED'); };
const match = (value, digest) => typeof value === 'string' && digest && timingSafeEqual(hash(value), digest);
const minute = 60_000;

async function assets() {
  const bundle = await require('esbuild').build({
    stdin: { resolveDir: resolve('apps/web'), contents: `
      import { mount } from './components/local-accounts';
      import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
      import * as device from '../../scripts/spikes/device.mjs';
      mount(startRegistration, startAuthentication, device);
    ` },
    bundle: true, minify: true, write: false, outdir: 'unused', jsx: 'automatic',
    nodePaths: [resolve('.local/sirr-m0/node_modules')], plugins: [publicAssets], loader: assetLoaders,
    external: ['@hpke/chacha20poly1305', '@hpke/dhkem-x448', '@hpke/ml-kem', '@hpke/hybridkem-x-wing',
      '@noble/ciphers/*', '@noble/post-quantum/*', 'node:crypto'],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const result = new Map();
  for (const [ext, type] of [['js', 'text/javascript'], ['css', 'text/css']]) {
    result.set('/accounts.' + ext, [type, bundle.outputFiles.find(file => file.path.endsWith('.' + ext)).contents]);
  }
  for (const lang of ['en', 'ar']) {
    const ar = lang === 'ar';
    for (const variant of [lang, lang + '-dark']) {
      const file = '/' + variant + '.svg';
      result.set(file, ['image/svg+xml', await readFile('apps/web/public/brand' + file)]);
    }
    result.set('/' + lang, ['text/html; charset=utf-8', '<!doctype html><html lang="' + lang +
      '" dir="' + (ar ? 'rtl' : 'ltr') + '"><meta charset="utf-8"><title>' +
      (ar ? 'سرّ — الحسابات' : 'sirr — Accounts') + '</title><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<link rel="stylesheet" href="/accounts.css"><main></main><script src="/accounts.js"></script></html>']);
  }
  return result;
}

function accountAccess(db, origin, setupCode, pairs) {
  let setup = hash(setupCode);
  const setupUntil = performance.now() + 10 * minute;
  let credential;
  const attempts = new Map();
  const rpID = 'localhost';
  const limit = key => {
    const now = performance.now();
    for (const [id, counter] of attempts) if (now >= counter.until) attempts.delete(id);
    const counter = attempts.get(key) ?? { count: 0, until: now + minute };
    if (++counter.count > (key === '*' ? 40 : 10)) deny();
    attempts.set(key, counter);
  };
  return async (session, data) => {
    if (data.op === 'logout') return { rotate: true };
    if (data.op === 'leave') {
      delete session.pending;
      await pairs.leave(session);
      return db.list(session.actor);
    }
    if (data.op === 'chat') return pairs.step(session, data);
    if (data.op === 'pair' && !session.actor?.admin) return pairs.join(session, data.target);
    if (data.op === 'setup') {
      limit('*');
      if (session.actor || credential || performance.now() >= setupUntil || !match(data.code, setup)) deny();
      const password = await verifier(data.password);
      if (!match(data.code, setup) || performance.now() >= setupUntil) deny();
      setup = undefined;
      const options = await webauthn.generateRegistrationOptions({
        rpName: 'Sirr local', rpID, userName: 'admin', attestationType: 'none',
        authenticatorSelection: { userVerification: 'required' },
      });
      session.pending = { password, op: 'register', challenge: options.challenge, until: performance.now() + 5 * minute };
      return { register: options };
    }
    if (data.op === 'register') {
      const action = session.pending;
      delete session.pending;
      if (credential || action?.op !== 'register' || performance.now() >= action.until) deny();
      const result = await webauthn.verifyRegistrationResponse({
        response: data.response, expectedChallenge: action.challenge, expectedOrigin: origin,
        expectedRPID: rpID, requireUserVerification: true,
      });
      if (!result.verified || performance.now() >= action.until) deny();
      await db.bootstrap(action.password);
      credential = result.registrationInfo.credential;
      return { rotate: true, state: 'created' };
    }
    if (data.op === 'assert') {
      const action = session.pending;
      delete session.pending;
      if (!credential || !action?.actor || performance.now() >= action.until ||
          data.response?.id !== credential.id) deny();
      const before = credential.counter;
      const result = await webauthn.verifyAuthenticationResponse({
        response: data.response, expectedChallenge: action.challenge, expectedOrigin: origin,
        expectedRPID: rpID, credential, requireUserVerification: true,
      });
      if (!result.verified || before !== credential.counter || performance.now() >= action.until) deny();
      credential.counter = result.authenticationInfo.newCounter;
      if (action.op === 'login') return { rotate: true, actor: action.actor, ...await db.list(action.actor) };
      if (session.actor !== action.actor) deny();
      if (action.op === 'pair') return pairs.join(session, action.target);
      const change = await db.manage(session.actor, action);
      if (action.op !== 'provision') await pairs.sweep(action.target);
      return { ...change, ...await db.list(session.actor) };
    }
    if (data.op === 'change') {
      await db.change(session.actor, data.password);
      return { rotate: true, state: 'changed' };
    }
    if (data.op === 'list') return db.list(session.actor);
    let actor = session.actor;
    if (data.op === 'login') {
      if (actor) deny();
      limit('*');
      limit(username(data.name));
      actor = await db.authenticate(data.name, data.password);
      if (actor.temporary) return { rotate: true, actor, state: 'change' };
      if (!actor.admin) return { rotate: true, actor, ...await db.list(actor) };
    } else if (!actor?.admin || !['provision', 'reset', 'enable', 'disable', 'pair'].includes(data.op)) deny();
    if (!credential) deny();
    const options = await webauthn.generateAuthenticationOptions({
      rpID, allowCredentials: [{ id: credential.id }], userVerification: 'required',
    });
    session.pending = { actor, target: data.target, op: data.op, challenge: options.challenge,
      until: performance.now() + 5 * minute };
    return { authenticate: options };
  };
}

export async function withLocalAccounts(run) {
  const files = await assets();
  await withTestDatabase(async ({ pool }) => {
    const db = await directory(pool);
    const sessions = new Map();
    const setup = random();
    const managed = new ManagedSessions();
    const pairs = pairing(db, managed);
    const site = async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; " +
        "media-src blob:; font-src data:; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
      let held;
      try {
        if ('https://' + req.headers.host !== origin) deny();
        if (req.method === 'GET' && files.has(req.url)) {
          const [type, bytes] = files.get(req.url);
          res.writeHead(200, { 'Content-Type': type });
          return res.end(bytes);
        }
        if (req.method !== 'POST' || req.url !== '/account' || req.headers.origin !== origin ||
            req.headers['content-type'] !== 'application/json' || req.headers['content-encoding']) deny();
        let text = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          text += chunk;
          if (text.length > 32_768) deny();
        }
        const data = JSON.parse(text);
        const now = performance.now();
        for (const [id, entry] of sessions) if (now >= Math.min(entry.idle, entry.until)) sessions.delete(id);
        const cookies = (req.headers.cookie ?? '').split(';').map(s => s.trim()).filter(s => s.startsWith('__Host-account='));
        const key = cookies.length === 1 ? hash(cookies[0].slice('__Host-account='.length)).toString('hex') : '';
        const session = sessions.get(key);
        const rotate = async actor => {
          sessions.delete(key);
          await pairs.leave(session);
          if (sessions.size >= 128) deny();
          const token = random(), csrf = random(), start = performance.now();
          sessions.set(hash(token).toString('hex'), { actor, csrf: hash(csrf), idle: start + 15 * minute,
            until: start + (actor?.temporary ? 5 : actor ? 480 : 15) * minute });
          res.setHeader('Set-Cookie', '__Host-account=' + token + '; Secure; HttpOnly; SameSite=Strict; Path=/');
          return csrf;
        };
        let result;
        if (data.op === 'start') {
          if (session?.busy) deny();
          result = { csrf: await rotate(null) };
        } else {
          if (!session || session.busy || !match(req.headers['x-sirr-csrf'], session.csrf)) deny();
          session.busy = true;
          held = session;
          session.idle = now + 15 * minute;
          const { rotate: replace, actor, cookie, ...response } = await access(session, data);
          if (sessions.get(key) !== session || performance.now() >= session.until) deny();
          if (cookie) res.setHeader('Set-Cookie', cookie);
          result = replace ? { ...response, csrf: await rotate(actor) } : response;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end('{"code":"DENIED"}');
      } finally { if (held) held.busy = false; }
    };
    const gateway = await listenManaged(pool, managed, undefined, loopbackTls(), site);
    const { origin } = gateway;
    const access = accountAccess(db, origin, setup, pairs);
    const timer = setInterval(() => void pairs.sweep().catch(() => {
      console.warn('Device cleanup unavailable');
    }), 1000).unref();
    try { await run({ origin, setup, pool }); }
    finally { clearInterval(timer); sessions.clear(); await gateway.close(); }
  });
}

if (import.meta.main) {
  if (!process.stdout.isTTY) throw Error('A private interactive terminal is required');
  await withLocalAccounts(async ({ origin, setup }) => {
    console.log('Local trial, synthetic accounts only. Open separate browser profiles for the two roles.');
    console.log(origin + '/ar', origin + '/en');
    console.log('Single-use administrator enrollment code, expires in 10 minutes', setup);
    await new Promise(resolve => {
      const timeout = setTimeout(resolve, 55 * minute);
      const stop = () => { clearTimeout(timeout); resolve(); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  });
}
