import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  agentRules: false,
  output: 'standalone',
  outputFileTracingRoot: path.join(process.cwd(), '../..'),
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:locale(ar|en)/:page(accounts|rooms)',
      headers: [
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; form-action 'none'; base-uri 'none'; connect-src 'self'" },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ],
    }];
  },
};
export default nextConfig;
