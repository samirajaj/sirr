import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';

const require = createRequire(resolve('.local/sirr-m0/package.json'));

// Never use a default or a caller-provided browser profile. A normal shutdown
// must flush IndexedDB before the new browser process opens this directory.
export async function withTestProfile(run) {
  const parent = await realpath('.local');
  const profile = await mkdtemp(join(parent, 'sirr-test-profile-'));
  let context;
  const start = async () => {
    await context?.close();
    context = await require('playwright').chromium.launchPersistentContext(profile, {
      channel: process.env.SIRR_TEST_BROWSER ?? 'chrome', headless: true,
      ignoreHTTPSErrors: true, serviceWorkers: 'block',
      args: ['--renderer-process-limit=2', '--disable-background-networking'],
    });
    return context;
  };
  try { await run(start); }
  finally {
    await context?.close();
    const path = await realpath(profile);
    if (path !== profile || dirname(path) !== parent || !/^sirr-test-profile-[A-Za-z0-9]{6}$/.test(basename(path))) {
      throw Error('Unexpected temporary profile path');
    }
    await rm(path, { recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}
