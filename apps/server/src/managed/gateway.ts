import { createServer, type RequestListener } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import type { Pool } from 'pg';
import { WebSocketServer, type WebSocket } from 'ws';
import { requireAccess, type ManagedAccessStore } from './access.js';
import { ManagedSessions } from './sessions.js';
import { append, history, readEnvelope } from './messages.js';
import { PrivateObjects } from './objects.js';

const errors = new Map([['AUTH_REQUIRED', 401], ['DENIED', 403], ['NOT_FOUND', 404], ['INVALID', 400],
  ['TOO_LARGE', 413], ['CONFLICT', 409], ['QUOTA', 409], ['LIMITED', 429]]);
const uuid = '[a-f0-9-]{36}';
const conversation = new RegExp('^/api/v1/conversations/(' + uuid + ')/messages$');
const attachment = new RegExp('^/api/v1/conversations/(' + uuid + ')/attachments/(' + uuid + ')(/content)?$');
const uploads = new RegExp('^/api/v1/conversations/(' + uuid + ')/uploads(?:/(' + uuid + '))?$');

// Private integration listener. No public bind, login, bootstrap or test backdoor.
export async function listenManaged(pool: Pool, sessions: ManagedSessions, objects = new PrivateObjects(pool),
  tls?: { cert: string; key: string }, site?: RequestListener) {
  if (site && !tls) throw new Error('Loopback account UI requires HTTPS');
  let origin = '';
  const scheme = tls ? 'https://' : 'http://';
  const store: ManagedAccessStore = {
    async canAccess(s, id, file) {
      const result = await pool.query('SELECT managed.can_access($1,$2,$3,$4,$5) AS allowed',
        [s.accountId, s.generation, s.deviceId, id, file ?? null]);
      return result.rows[0]?.allowed === true;
    },
  };
  const listener: RequestListener = async (req, res) => {
    const reply = (status: number, data: object) => {
      res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify(data));
    };
    try {
      if (scheme + req.headers.host !== origin) throw new Error('DENIED');
      if (site && !req.url?.startsWith('/api/')) return site(req, res);
      if (req.headers.origin !== origin && (req.method !== 'GET' || req.headers['sec-fetch-site'] !== 'same-origin')) {
        throw new Error('DENIED');
      }
      const handle = sessions.handle(req.headers.cookie);
      const session = sessions.principal(handle, true);
      const path = req.url ?? '';
      if (req.method === 'POST' && path === '/api/v1/socket-ticket') {
        return reply(201, { ticket: sessions.ticket(handle, origin, req.headers['x-sirr-csrf']) });
      }
      const upload = uploads.exec(path);
      if (upload?.[1]) {
        sessions.checkCsrf(handle, req.headers['x-sirr-csrf']);
        await requireAccess(store, session, { kind: 'send', conversationId: upload[1] });
        if (req.method === 'POST' && !upload[2]) {
          return reply(201, await objects.stage(req, session, upload[1], () => sessions.principal(handle)));
        }
        if (req.method === 'DELETE' && upload[2]) {
          await objects.cancel(session, upload[1], upload[2]);
          return reply(200, { cancelled: true });
        }
        throw new Error('NOT_FOUND');
      }
      const file = attachment.exec(path);
      const [route, cursor] = path.split('?before=');
      if (path.split('?before=').length > 2) throw new Error('INVALID');
      const id = file?.[1] ?? conversation.exec(route!)?.[1];
      if (req.method === 'POST' && id && !file && cursor === undefined) {
        sessions.checkCsrf(handle, req.headers['x-sirr-csrf']);
        await requireAccess(store, session, { kind: 'send', conversationId: id });
        const command = await readEnvelope(req);
        const verify = () => sessions.principal(handle);
        const { created, receipt } = await append(pool, session, id, command, verify);
        verify();
        if (created) void refresh(id);
        return reply(created ? 201 : 200, receipt);
      }
      if (!id || req.method !== 'GET') throw new Error('NOT_FOUND');
      if (file?.[2]) {
        const attachmentId = file[2];
        await requireAccess(store, session, { kind: 'attachment', conversationId: id, attachmentId });
        sessions.principal(handle);
        if (file[3]) {
          if (req.headers.range !== undefined) throw new Error('INVALID');
          return await objects.download(res, session, id, attachmentId, () => sessions.principal(handle));
        }
        return reply(200, { attachmentId });
      }
      await requireAccess(store, session, { kind: 'history', conversationId: id });
      const page = await history(pool, session, id, cursor);
      sessions.principal(handle);
      return reply(200, page);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      const code = error instanceof Error && errors.has(error.message) ? error.message : 'UNAVAILABLE';
      reply(errors.get(code) ?? 503, { code });
    }
  };
  const limits = { requestTimeout: 10_000, headersTimeout: 5000 };
  const server = tls ? createSecureServer({ ...limits, ...tls }, listener) : createServer(limits, listener);
  server.maxConnections = site ? 32 : 128;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const subscribed = new Map<WebSocket, { handle: string; id: string }>();
  server.on('upgrade', (req, connection, head) => {
    const handle = sessions.handle(req.headers.cookie);
    if (req.url !== '/api/v1/events' || req.headers.origin !== origin ||
        scheme + req.headers.host !== origin || req.headers['sec-websocket-protocol'] !== 'sirr.v1') {
      return connection.destroy();
    }
    try { sessions.principal(handle); } catch { return connection.destroy(); }
    sockets.handleUpgrade(req, connection, head, socket => {
      const timer = setTimeout(() => socket.terminate(), 5000).unref();
      socket.once('close', () => { clearTimeout(timer); subscribed.delete(socket); });
      socket.on('error', () => socket.terminate());
      let authenticated = false;
      let pending = false;
      socket.on('message', async (bytes, binary) => {
        try {
          if (binary || pending || subscribed.has(socket)) throw new Error('DENIED');
          const text = bytes.toString();
          if (!authenticated) {
            sessions.connect(handle, origin, text);
            authenticated = true;
            socket.send('ready');
            return;
          }
          pending = true;
          const session = sessions.principal(handle, true);
          await requireAccess(store, session, { kind: 'subscribe', conversationId: text });
          sessions.principal(handle);
          if (socket.readyState !== socket.OPEN) return;
          clearTimeout(timer);
          subscribed.set(socket, { handle, id: text });
          socket.send('subscribed');
        } catch { socket.close(1008); }
      });
    });
  });
  async function refresh(id?: string) {
    await Promise.all([...subscribed].map(async ([socket, sub]) => {
      if (id && id !== sub.id) return;
      try {
        await requireAccess(store, sessions.principal(sub.handle), { kind: 'delivery', conversationId: sub.id });
        sessions.principal(sub.handle);
        if (socket.bufferedAmount > 262_144) throw new Error('LIMITED');
        if (id && socket.readyState === socket.OPEN) socket.send('changed');
      } catch { subscribed.delete(socket); socket.close(1008); }
    }));
  }
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Unavailable');
  origin = scheme + (site ? 'localhost:' : '127.0.0.1:') + address.port;
  const heartbeat = setInterval(() => void refresh(), 15_000).unref();
  const sweep = setInterval(() => void objects.sweep().catch(() => {
    console.warn('Private object cleanup unavailable');
  }), 60_000).unref();
  return { origin, notify: (id: string) => refresh(id), async close() {
    clearInterval(heartbeat);
    clearInterval(sweep);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  } };
}
