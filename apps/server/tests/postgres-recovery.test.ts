import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { preparePostgresRestore } from '../src/managed/postgres-recovery.js';

const current = { revision: 3n, accounts: [], devices: [], grants: [] };

function fixture(fail = '') {
  const commands: string[] = [];
  let released: boolean | undefined;
  const pool = {
    async connect() {
      return {
        async query(sql: string) {
          const command = sql.split(' ')[0]!;
          commands.push(command);
          if (fail === command) throw Error('DATABASE_ERROR');
          if (fail === 'aborted' && command === 'COMMIT') return { command: 'ROLLBACK' };
          return { rows: [], command };
        },
        release(discard: boolean) { released = discard; },
      };
    },
  } as unknown as Pool;
  return { pool, commands, released: () => released };
}

test('recovery cannot return a session store before a confirmed commit', async () => {
  for (const fail of ['LOCK', 'DELETE', 'UPDATE', 'COMMIT', 'aborted']) {
    const { pool, commands, released } = fixture(fail);
    await assert.rejects(preparePostgresRestore(pool, current, 3n));
    assert.equal(commands.at(-1), 'ROLLBACK');
    assert.equal(released(), false);
  }
  const { pool, commands } = fixture();
  await preparePostgresRestore(pool, current, 3n);
  assert.deepEqual(commands.slice(-4), ['DELETE', 'DELETE', 'UPDATE', 'COMMIT']);
});

test('inventory mismatch including an unbound device stops recovery before writes', async () => {
  for (const authority of [{ ...current, accounts: ['member'] }, { ...current, devices: ['new'] }, null]) {
    const { pool, commands } = fixture();
    await assert.rejects(preparePostgresRestore(pool, authority, 3n), /RECOVERY_BLOCKED/);
    assert.ok(!commands.includes('DELETE'));
    assert.equal(commands.at(-1), 'ROLLBACK');
  }
});
