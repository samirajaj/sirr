import type { NextConfig } from 'next';
import path from 'node:path';

const nextConfig: NextConfig = {
  agentRules: false,
  output: 'standalone',
  outputFileTracingRoot: path.join(process.cwd(), '../..'),
  poweredByHeader: false,
};
export default nextConfig;
