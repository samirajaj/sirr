import { resolve } from 'node:path';

// Isolated harnesses have no Next.js public file server. Bundle only assets
// used by the shared stylesheet instead of issuing unauthenticated requests.
export const publicAssets = {
  name: 'sirr-local-assets',
  setup(build) {
    build.onResolve({ filter: /^\/(fonts\/[\w-]+\.woff2|brand\/[\w-]+\.svg|icon-192\.png)$/ },
      ({ path }) => ({ path: resolve('apps/web/public', path.slice(1)) }));
  },
};
export const assetLoaders = { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' };
