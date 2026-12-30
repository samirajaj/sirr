import { publicPages, siteOrigin } from '../lib/discovery';

export const dynamic = 'force-dynamic';

export default function sitemap() {
  return publicPages(siteOrigin());
}
