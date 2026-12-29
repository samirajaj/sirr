// Private fixture for synthetic transport checks. Never expose this server.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { createWriteStream, statSync, renameSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';

const limit = 5_000_000;
const mode = process.argv[2];
if (mode === 'server') {
  const server = createServer(async (req, res) => {
    if (req.url === '/health') return res.end('ok');
    if (req.method === 'GET') return res.end(String(statSync('/objects/test').size));
    const file = createWriteStream('/objects/pending');
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes <= limit && !file.write(chunk)) await once(file, 'drain');
    }
    file.end();
    await finished(file);
    if (bytes > limit) {
      rmSync('/objects/pending');
      res.writeHead(413).end();
    } else {
      renameSync('/objects/pending', '/objects/test');
      res.writeHead(201).end();
    }
  });
  // RFC 6455 opening handshake and one fixed server frame. No client frames processed.
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] +
      '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
      'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.write(Buffer.from([0x81, 2, 111, 107]));
    socket.on('error', () => socket.destroy());
  });
  server.listen(8080);
} else {
  const ws = new WebSocket('ws://service:8080');
  const deadline = setTimeout(() => process.exit(2), 40_000);
  const [event] = await once(ws, 'message');
  assert.equal(event.data, 'ok');
  if (mode === 'watch') {
    console.log('connected');
    await once(ws, 'close');
    console.log('disconnected');
  } else {
    if (mode === 'upload') {
      for (const size of [limit, limit + 1]) {
        const result = await fetch('http://service:8080/object', {
          method: 'PUT', body: Buffer.alloc(size), signal: AbortSignal.timeout(8000),
        });
        assert.equal(result.status, size === limit ? 201 : 413);
      }
    }
    assert.equal(await (await fetch('http://service:8080/object')).text(), String(limit));
  }
  clearTimeout(deadline);
  process.exit(0);
}
