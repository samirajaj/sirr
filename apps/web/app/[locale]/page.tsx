import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDictionary, isLocale } from '@sirr/i18n';
import { publicPageMetadata } from '../../lib/discovery';
import { PageSchema } from '../../components/page-schema';
import { AndroidMark, Arrow, ConversationArt, RoomExample } from '../../components/illustrations';
import { latestRelease, repository } from '../../lib/links';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return publicPageMetadata(locale);
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = getDictionary(locale);
  return <main id="main">
    <PageSchema locale={locale} />
    <section className="hero">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <h1>{copy.hero.first}<br />{copy.hero.second}</h1>
          <p className="hero-description">{copy.hero.description}</p>
          <div className="hero-actions">
            <a className="button button-solid" href="#modes">{copy.hero.primary}<Arrow /></a>
            <Link className="button button-outline" href={`/${locale}/download`}><AndroidMark />{copy.hero.secondary}</Link>
          </div>
          <p className="availability">{copy.hero.note}</p>
        </div>
        <RoomExample copy={copy.example} />
      </div>
    </section>
    <section className="modes wrap" id="modes">
      <h2>{copy.modes.title}</h2>
      <div className="mode-grid">
        <article><ConversationArt group /><h3>{copy.modes.ephemeral}</h3><p>{copy.modes.group}</p></article>
        <article><ConversationArt group={false} /><h3>{copy.modes.managed}</h3><p>{copy.modes.individual}</p></article>
      </div>
      <Link className="text-link" href={`/${locale}/features`}>{copy.modes.more}<Arrow /></Link>
    </section>
    <section className="android-banner wrap" id="android">
      <span className="app-icon" aria-hidden="true" />
      <div><h2>{copy.android.title}</h2><p>{copy.android.status}</p></div>
      <a className="button release" href={latestRelease}><AndroidMark />{copy.android.action}</a>
    </section>
    <section className="faq wrap" id="faq">
      <h2>{copy.faq.title}</h2>
      <div>{copy.faq.items.map(({ question, answer }) => (
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>
      ))}</div>
    </section>
    <section className="developer">
      <div className="wrap developer-inner">
        <div><h2>{copy.developer.title}</h2><p>{copy.developer.text}</p></div>
        <div className="hero-actions">
          <a className="button button-solid" href={repository}>{copy.nav.source}<Arrow /></a>
          <Link className="button button-outline" href={`/${locale}/self-hosting`}>{copy.developer.hosting}</Link>
        </div>
      </div>
    </section>
  </main>;
}
