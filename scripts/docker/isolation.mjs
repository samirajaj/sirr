import assert from 'node:assert/strict';
import { withProject } from './probe.mjs';

await withProject(new URL('isolation.yml', import.meta.url), {}, (compose, docker) => {
  compose('up', '-d', '--wait', '--wait-timeout', '60');
  const inspect = name => JSON.parse(docker('inspect', compose('ps', '-q', name)))[0];
  const database = inspect('database');
  const temporary = inspect('temporary');
  const managed = inspect('managed');
  const [address] = Object.values(database.NetworkSettings.Networks).map(n => n.IPAddress);
  assert.ok(address);
  assert.equal(temporary.Mounts.length, 0);
  assert.equal(temporary.HostConfig.ReadonlyRootfs, true);
  assert.equal(temporary.HostConfig.LogConfig.Type, 'none');
  assert.ok(!temporary.Config.Env.some(s => /^(PG|POSTGRES|DATABASE|MEDIA|AWS)/.test(s)));
  assert.ok(managed.Mounts.some(m => m.Destination === '/private-media'));

  // Compare against a positive control and use the address to bypass DNS.
  const probe = `
    const fs = require('node:fs');
    const net = require('node:net');
    const connect = host => new Promise(resolve => {
      const socket = net.connect(5432, host);
      const finish = result => { socket.destroy(); resolve(result); };
      socket.setTimeout(2000, () => finish('TIMEOUT'));
      socket.once('connect', () => finish('CONNECTED'));
      socket.once('error', err => finish(err.code));
    });
    Promise.all(['database', process.argv[1]].map(connect)).then(([dns, ip]) => {
      const rssKiB = Number(fs.readFileSync('/proc/1/status', 'utf8').match(/VmRSS:\\s+(\\d+)/)[1]);
      console.log(JSON.stringify({dns, ip, media: fs.existsSync('/private-media'), rssKiB}));
    });
  `;
  const measure = service => JSON.parse(compose('exec', '-T', service, 'node', '-e', probe, address));
  const control = measure('managed');
  const isolated = measure('temporary');
  console.log({ control, isolated });
  assert.equal(control.dns, 'CONNECTED');
  assert.equal(control.ip, 'CONNECTED');
  assert.equal(control.media, true);
  assert.equal(isolated.media, false);
  assert.ok(['EAI_AGAIN', 'ENOTFOUND', 'ENETUNREACH', 'TIMEOUT'].includes(isolated.dns));
  assert.ok(['EHOSTUNREACH', 'ENETUNREACH', 'EACCES', 'TIMEOUT'].includes(isolated.ip));
  assert.ok(control.rssKiB > 0 && isolated.rssKiB > 0);
});
