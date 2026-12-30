import type { Locale, Section } from '@sirr/i18n';
import { structuredData } from '../lib/discovery';

export function PageSchema({ locale, section }: { locale: Locale; section?: Section }) {
  const data = structuredData(locale, section);
  return data ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: data }} /> : null;
}
