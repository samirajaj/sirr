import Link from 'next/link';
import { getDictionary, sections, type Locale } from '@sirr/i18n';
import { LanguageSwitch } from './language-switch';
import { ThemeToggle } from './theme-toggle';

export function Header({ locale }: { locale: Locale }) {
  const copy = getDictionary(locale);
  return <header className="site-header wrap">
    <Link className="brand" href={`/${locale}`} aria-label={`Sirr · ${copy.nav.home}`} />
    <nav className="main-nav" aria-label={copy.nav.home}>
      <Link href={`/${locale}#modes`}>{copy.nav.modes}</Link>
      <Link href={`/${locale}#development`}>{copy.nav.development}</Link>
      <Link href={`/${locale}/security`}>{copy.nav.security}</Link>
      <Link href={`/${locale}#faq`}>{copy.faq.title}</Link>
    </nav>
    <div className="header-tools">
      <LanguageSwitch locale={locale} label={copy.nav.language} />
      <ThemeToggle label={copy.nav.theme} />
      <a className="source-link" href="https://github.com/samirajaj/sirr">{copy.nav.source}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M7 6h11v11" /></svg></a>
    </div>
  </header>;
}

export function Footer({ locale }: { locale: Locale }) {
  const copy = getDictionary(locale);
  return <footer className="site-footer wrap">
    <div><span className="brand" aria-hidden="true" /><p className="footer-tagline">{copy.footer.text}</p><p className="muted">{copy.footer.copyright}</p></div>
    <nav aria-label={copy.footer.text} className="footer-links">
      {sections.map(section => <Link key={section} href={`/${locale}/${section}`}>{copy.pages[section].title}</Link>)}
      <a href="https://github.com/samirajaj/sirr/blob/main/LICENSE">{copy.footer.license}</a>
    </nav>
  </footer>;
}
