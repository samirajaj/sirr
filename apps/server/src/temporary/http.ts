import { createServer, type IncomingMessage, type RequestListener } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { RoomError, TemporaryRooms } from './rooms.js';

const statuses = { INVALID: 400, DENIED: 403, ENDED: 410, LIMITED: 429, UNAVAILABLE: 503 };
export type LocalAssets = ReadonlyMap<string, { type: string; bytes: Uint8Array }>;

async function body<K extends string>(req: IncomingMessage, fields: K[]): Promise<{
  [P in K]: P extends 'minutes' ? number : string
}> {
  if (req.headers['content-type'] !== 'application/json' || req.headers['content-encoding']) throw new RoomError('INVALID');
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    text += chunk;
    if (text.length > 2048) throw new RoomError('INVALID');
  }
  try {
    // Only flat string fields and integer minutes. Reject duplicate names and
    // alternative escape spellings before treating the payload as a command.
    const data = JSON.parse(text);
    if (!data || Array.isArray(data) || typeof data !== 'object' ||
        Object.keys(data).length !== fields.length ||
        fields.some(k => !Object.hasOwn(data, k) ||
          (k === 'minutes' ? !Number.isInteger(data[k]) : typeof data[k] !== 'string')) ||
        JSON.stringify(data) !== text.replace(/"(?:\\.|[^"\\])*"|\s+/g, part => part.startsWith('"') ? part : '')) {
      throw new RoomError('INVALID');
    }
    return data;
  } catch { throw new RoomError('INVALID'); }
}

// Isolated listener for the loopback profile. No public bind, proxy trust,
// client-supplied source, generic request logger or managed service imports.
export async function listenForCreation(rooms: TemporaryRooms, sweepRelay: () => void = () => {},
  tls?: { cert: string; key: string }, assets?: LocalAssets) {
  let origin = '';
  const scheme = tls ? 'https://' : 'http://';
  let reset = 0;
  let attempts = 0;
  const listener: RequestListener = async (req, res) => {
    const reply = (status: number, data?: unknown) => {
      res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json',
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
      res.end(data === undefined ? undefined : JSON.stringify(data));
    };
    try {
      const source = req.socket.remoteAddress;
      if (!source || scheme + req.headers.host !== origin) throw new RoomError('DENIED');
      if (tls && assets && req.method === 'GET') {
        const asset = assets.get(req.url ?? '');
        if (!asset || (req.headers.origin && req.headers.origin !== origin)) return reply(404);
        res.writeHead(200, {
          'Content-Type': asset.type, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self' wss://" +
            req.headers.host + "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        });
        return res.end(asset.bytes);
      }
      if (req.headers.origin !== origin) throw new RoomError('DENIED');
      const now = performance.now();
      if (now >= reset) { reset = now + 1000; attempts = 0; }
      if (++attempts > 32) throw new RoomError('LIMITED');
      if (req.method !== 'POST') throw new RoomError('INVALID');
      switch (req.url) {
        case '/api/v1/verification/challenges': {
          const input = await body(req, ['mailbox']);
          return reply(201, { challenge: await rooms.challenge(source, input.mailbox) });
        }
        case '/api/v1/verification/grants': {
          const input = await body(req, ['challenge', 'code']);
          return reply(201, { grant: rooms.verify(input.challenge, input.code), expiresInSeconds: 120 });
        }
        case '/api/v1/rooms': {
          const input = await body(req, ['grant', 'minutes']);
          return reply(201, rooms.create(source, input.grant, input.minutes));
        }
        default: {
          const id = /^\/api\/v1\/rooms\/([a-zA-Z0-9_-]{43})\/end$/.exec(req.url ?? '')?.[1];
          if (!id) throw new RoomError('INVALID');
          const input = await body(req, ['owner']);
          rooms.terminate(id, input.owner);
          sweepRelay();
          return reply(204);
        }
      }
    } catch (error) {
      const code = error instanceof RoomError ? error.code : 'UNAVAILABLE';
      reply(statuses[code], { code });
    }
  };
  const limits = { requestTimeout: 10_000, headersTimeout: 5_000 };
  const server = tls ? createSecureServer({ ...tls, ...limits }, listener) : createServer(limits, listener);
  server.maxConnections = 64;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Loopback listener unavailable');
  origin = scheme + '127.0.0.1:' + address.port;
  const timer = setInterval(() => { rooms.sweep(); sweepRelay(); }, 30_000).unref();
  server.once('close', () => clearInterval(timer));
  return { origin, server };
}
