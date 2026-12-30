import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { direction, getDictionary, isLocale } from '@sirr/i18n';
import { Header, Footer } from '../../components/chrome';
import '../globals.css';

export const dynamic = 'force-dynamic';
export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = getDictionary(locale);
  return <html lang={locale} dir={direction(locale)} suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{ __html: `try {
        const saved = localStorage.getItem('sirr.theme');
        if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
      } catch {}` }} />
    </head>
    <body>
      <a className="skip-link" href="#main">{copy.nav.skip}</a>
      <Header locale={locale} />
      {children}
      <Footer locale={locale} />
    </body>
  </html>;
}
