import { createPublicRuntimeConfig } from '@sirr/contracts';

export const dynamic = 'force-dynamic';
export function GET() {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  try {
    const fallback = process.env['VERCEL'] === '1' ? 'same-origin' : undefined;
    const config = createPublicRuntimeConfig(process.env['SIRR_PUBLIC_API_URL'] ?? fallback);
    return Response.json(config, { headers });
  } catch {
    return Response.json({ code: 'CONFIG_UNAVAILABLE' }, { status: 503, headers });
  }
}
