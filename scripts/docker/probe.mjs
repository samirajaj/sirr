import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Only tear down containers and volumes belonging to this invocation.
export async function withProject(file, overrides, check) {
  const project = 'sirr-probe-' + randomBytes(10).toString('hex');
  const env = { ...process.env, ...overrides, POSTGRES_PASSWORD: randomBytes(32).toString('hex') };
  const docker = (...args) => execFileSync('docker', args, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], timeout: 120_000, env,
  }).trim();
  const compose = (...args) => docker('compose', '--project-name', project,
    '--env-file', fileURLToPath(new URL('../../.env.example', import.meta.url)),
    '-f', fileURLToPath(file), ...args);
  try {
    await check(compose, docker, env.POSTGRES_PASSWORD);
  } finally {
    compose('down', '--volumes', '--timeout', '5');
  }
}
