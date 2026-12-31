'use client';

import Link from 'next/link';
import { useSelectedLayoutSegment } from 'next/navigation';
import { isSection, type Locale } from '@sirr/i18n';

export function LanguageSwitch({ locale, label }: { locale: Locale; label: string }) {
  const alternateLocale = locale === 'ar' ? 'en' : 'ar';
  const activeSection = useSelectedLayoutSegment();
  const sectionPath = activeSection && (activeSection === 'accounts' || activeSection === 'rooms' || isSection(activeSection))
    ? `/${activeSection}` : '';

  return (
    <Link
      className="language-switch"
      href={`/${alternateLocale}${sectionPath}`}
      lang={alternateLocale}
      hrefLang={alternateLocale}
    >
      {label}
    </Link>
  );
}
