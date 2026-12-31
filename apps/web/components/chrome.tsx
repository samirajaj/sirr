import Link from 'next/link';
import { getDictionary, accountCopy, type Locale, type Section } from '@sirr/i18n';
import { accountOrigin } from '@sirr/contracts';
import { repository } from '../lib/links';
import { LanguageSwitch } from './language-switch';
import { ThemeToggle } from './theme-toggle';

function Brand({ locale }: { locale: Locale }) {
  const copy = getDictionary(locale);
  return <Link className="brand" href={`/${locale}`} aria-label={`${copy.name} · ${copy.nav.home}`} />;
}

export function Header({ locale }: { locale: Locale }) {
  const { nav } = getDictionary(locale);
  return <header className="site-header wrap">
    <Brand locale={locale} />
    <nav className="main-nav" aria-label={nav.home}>
      <Link href={`/${locale}#modes`}>{nav.modes}</Link>
      <Link href={`/${locale}/privacy`}>{nav.privacy}</Link>
      <Link href={`/${locale}/download`}>{nav.android}</Link>
      {accountOrigin(process.env)
        ? <Link className="account-link" prefetch={false} href={`/${locale}/accounts`}>{accountCopy[locale].title}</Link>
        : <Link href={`/${locale}#faq`}>{nav.faq}</Link>}
    </nav>
    <div className="header-tools">
      <LanguageSwitch locale={locale} label={nav.language} />
      <ThemeToggle label={nav.theme} />
      <a className="source-link" href={repository}>{nav.source}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M7 6h11v11" /></svg></a>
    </div>
  </header>;
}

export function Footer({ locale }: { locale: Locale }) {
  const { nav, footer } = getDictionary(locale);
  const link = (section: Section) => <Link href={`/${locale}/${section}`}>{footer.links[section]}</Link>;
  return <footer className="site-footer wrap">
    <div><Brand locale={locale} /><p>{footer.text}</p></div>
    <nav aria-label={footer.product}>
      <strong>{footer.product}</strong>{link('features')}{link('download')}<Link href={`/${locale}#faq`}>{nav.faq}</Link>
    </nav>
    <nav aria-label={footer.project}>
      <strong>{footer.project}</strong>{link('self-hosting')}<a href={repository}>{nav.source}</a>
      <a href={repository + '/blob/main/LICENSE'}>{footer.license}</a>
    </nav>
    <nav aria-label={footer.legal}>
      <strong>{footer.legal}</strong>{link('privacy')}{link('security')}{link('terms')}
    </nav>
  </footer>;
}
