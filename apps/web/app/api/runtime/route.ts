import { createPublicRuntimeConfig } from '@sirr/contracts';

export const dynamic = 'force-dynamic';
export function GET() {
  const config = createPublicRuntimeConfig(process.env['SIRR_PUBLIC_API_URL']);
  return Response.json(config, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
