import Link from 'next/link';
import { getDictionary, sections, type Locale } from '@sirr/i18n';
import { LanguageSwitch } from './language-switch';
import { ThemeToggle } from './theme-toggle';

export function Header({ locale }: { locale: Locale }) {
  const copy = getDictionary(locale);
  return <header className="site-header wrap">
    <Link className="brand" href={`/${locale}`} aria-label={`Sirr · ${copy.nav.home}`}>
      <span className="brand-mark" aria-hidden="true">س</span><span>Sirr<span className="brand-ar" lang="ar">سرّ</span></span>
    </Link>
    <nav className="main-nav" aria-label={copy.nav.home}>
      <Link href={`/${locale}#modes`}>{copy.nav.modes}</Link>
      <Link href={`/${locale}#development`}>{copy.nav.development}</Link>
      <Link href={`/${locale}/security`}>{copy.nav.security}</Link>
    </nav>
    <div className="header-tools">
      <LanguageSwitch locale={locale} label={copy.nav.language} />
      <ThemeToggle label={copy.nav.theme} />
      <a className="source-link" href="https://github.com/samirajaj/sirr">{copy.nav.source}</a>
    </div>
  </header>;
}

export function Footer({ locale }: { locale: Locale }) {
  const copy = getDictionary(locale);
  return <footer className="site-footer wrap">
    <div><p className="footer-tagline">{copy.footer.text}</p><p className="muted">{copy.footer.copyright}</p></div>
    <nav aria-label={copy.footer.text} className="footer-links">
      {sections.filter(section => section !== 'features').map(section => <Link key={section} href={`/${locale}/${section}`}>{copy.pages[section].title}</Link>)}
      <a href="https://github.com/samirajaj/sirr/blob/main/LICENSE">{copy.footer.license}</a>
    </nav>
  </footer>;
}
