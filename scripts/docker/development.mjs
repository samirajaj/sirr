import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import { createInterface } from 'node:readline';
import { withProject } from './probe.mjs';

const composeFile = new URL('../../compose.dev.yml', import.meta.url);
const ports = { POSTGRES_PORT: '0', MAILPIT_SMTP_PORT: '0', MAILPIT_UI_PORT: '0' };
const marker = randomUUID();

// Validate the development file without reading a developer's .env.
const args = ['compose', '--env-file', '.env.example', '-f', 'compose.dev.yml', 'config'];
const options = { cwd: new URL('../../', import.meta.url), encoding: 'utf8' };
assert.throws(() => execFileSync('docker', [...args, '--quiet'], {
  ...options, env: { ...process.env, POSTGRES_PASSWORD: '' }, stdio: 'pipe',
}), err => err.status !== 0 && err.stderr.includes('POSTGRES_PASSWORD'));
const config = JSON.parse(execFileSync('docker', [...args, '--format', 'json'], {
  ...options, env: { ...process.env, POSTGRES_PASSWORD: marker },
}));
const bindings = Object.values(config.services).flatMap(service => service.ports);
assert.equal(bindings.length, 3);
assert.ok(bindings.every(binding => binding.host_ip === '127.0.0.1'));
console.log('PASS empty password rejected and three configured ports restricted to loopback');
if (process.argv.includes('--config-only')) process.exit(0);

async function sendMail(port) {
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.setTimeout(8000, () => socket.destroy(new Error('SMTP timeout')));
  const lines = createInterface({ input: socket, crlfDelay: Infinity })[Symbol.asyncIterator]();
  async function expect(code) {
    let value;
    do {
      ({ value } = await lines.next());
      assert.equal(value?.slice(0, 3), code);
    } while (value[3] === '-');
  }
  try {
    await expect('220');
    for (const [line, code] of [
      ['EHLO probe.invalid', '250'], ['MAIL FROM:<sender@example.invalid>', '250'],
      ['RCPT TO:<receiver@example.invalid>', '250'], ['DATA', '354'],
      ['Subject: ' + marker + '\r\n\r\nSynthetic transport check\r\n.', '250'], ['QUIT', '221'],
    ]) {
      socket.write(line + '\r\n');
      await expect(code);
    }
  } finally {
    socket.destroy();
  }
}

await withProject(composeFile, { ...ports, POSTGRES_USER: 'sirr_dev', POSTGRES_DB: 'sirr_dev' }, async compose => {
  compose('up', '-d', '--wait', '--wait-timeout', '60');
  const sql = statement => compose('exec', '-T', 'postgres', 'psql', '-XAt', '-U', 'sirr_dev',
    '-d', 'sirr_dev', '-v', 'ON_ERROR_STOP=1', '-c', statement);
  console.log('PostgreSQL', sql('SHOW server_version'));
  sql("CREATE TABLE probe (id uuid PRIMARY KEY); INSERT INTO probe VALUES ('" + marker + "')");
  compose('up', '-d', '--force-recreate', '--wait', '--wait-timeout', '60', 'postgres');
  assert.equal(sql('SELECT id FROM probe'), marker);
  console.log('PASS PostgreSQL health and volume persistence across container replacement');
  function localPort(service, port) {
    const address = compose('port', service, port);
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    return Number(address.split(':')[1]);
  }
  localPort('postgres', '5432');
  const ui = localPort('mailpit', '8025');
  await sendMail(localPort('mailpit', '1025'));
  const messages = await fetch('http://127.0.0.1:' + ui + '/api/v1/messages', { signal: AbortSignal.timeout(5000) });
  assert.equal(messages.status, 200);
  assert.ok((await messages.json()).messages.some(message => message.Subject === marker));
  console.log('PASS synthetic SMTP delivery and retrieval from local Mailpit');
});
