import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { testGroup } from '../spikes/test-group.mjs';
import { withProject } from './probe.mjs';

await withProject(new URL('relay.yml', import.meta.url), {}, async (compose, docker) => {
  compose('up', '-d', '--wait');
  const container = compose('ps', '-q', 'temporary');
  const [config] = JSON.parse(docker('inspect', container));
  assert.equal(config.HostConfig.NetworkMode, 'none');
  assert.equal(config.HostConfig.LogConfig.Type, 'none');
  assert.ok(config.HostConfig.ReadonlyRootfs);
  assert.equal(config.Mounts.length, 2);
  assert.ok(config.Mounts.every(m => !m.RW && ['/temporary', '/relay-worker.mjs'].includes(m.Destination)));
  const changes = () => docker('diff', container).split('\n').filter(Boolean).sort();
  const before = changes();
  assert.ok(before.every(line => ['A /temporary', 'A /relay-worker.mjs'].includes(line)));
  const run = async scenario => {
    const child = spawn('docker', ['exec', '-i', container, 'node', '/relay-worker.mjs'], { timeout: 30000 });
    const exit = once(child, 'close');
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const diagnostics = [];
    child.stderr.on('data', bytes => diagnostics.push(bytes));
    try {
      await scenario(async command => {
        child.stdin.write(JSON.stringify(command) + '\n');
        const line = await lines.next();
        assert.ok(!line.done, 'Worker stopped');
        return JSON.parse(line.value);
      });
    } finally { child.stdin.end(); }
    assert.equal((await exit)[0], 0);
    assert.equal(diagnostics.length, 0);
    assert.deepEqual(changes(), before);
  };
  let previous;
  await run(async call => {
    const { id: room, invitation, owner } = (await call({ op: 'create' })).result;
    const group = await testGroup(['one', 'two', 'three'], room);
    for (const index of [0, 1, 2]) assert.deepEqual(await call({ op: 'join', index, room, invitation }), {});
    assert.equal((await call({ op: 'join', index: 3, room, invitation })).error, 'DENIED');
    assert.equal((await call({ op: 'end', room, owner: invitation })).error, 'DENIED');
    for (const index of [0, 1, 2]) {
      const marker = Buffer.from(randomUUID());
      const ciphertext = await group.send(index, marker);
      assert.ok(!ciphertext.includes(marker));
      const { result } = await call({ op: 'send', index, room, frame: ciphertext.toString('base64') });
      assert.deepEqual(result.map(([id]) => id), [0, 1, 2].filter(id => id !== index));
      for (const [target, data] of result) {
        const frame = Buffer.from(data, 'base64');
        assert.ok(ciphertext.equals(frame));
        const altered = Buffer.from(frame);
        altered[altered.length - 1] ^= 1;
        await assert.rejects(group.receive(target, altered));
        assert.ok((await group.receive(target, frame)).equals(marker));
        await assert.rejects(group.receive(target, frame));
      }
    }
    assert.equal((await call({ op: 'end', room, owner })).result, 0);
    assert.equal((await call({ op: 'join', index: 0, room, invitation })).error, 'ENDED');
    previous = (await call({ op: 'create' })).result;
  });
  compose('restart', 'temporary');
  await run(async call => {
    assert.equal((await call({ op: 'join', index: 0, room: previous.id, invitation: previous.invitation })).error, 'ENDED');
    const { result } = await call({ op: 'load' });
    assert.equal(result.peers, 400);
    assert.equal(result.deliveries, 3500);
    assert.ok(result.peakKiB < 160 * 1024);
    console.log('PASS three pinned MLS peers, replay, termination, read-only restart and synthetic fan-out', result);
  });
});
