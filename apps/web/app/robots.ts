import type { MetadataRoute } from 'next';
import { siteOrigin } from '../lib/discovery';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  // Leave previews crawlable so clients can see the noindex directive.
  return {
    rules: { userAgent: '*', disallow: ['/api/', '/admin/', '/rooms/', '/chat/'] },
    ...(origin ? { sitemap: origin + '/sitemap.xml' } : {}),
  };
}
