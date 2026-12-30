import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDictionary, isLocale } from '@sirr/i18n';
import { publicPageMetadata } from '../../lib/discovery';
import { PageSchema } from '../../components/page-schema';
import { BackendHealth } from '../../components/backend-health';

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
    <section className="hero"><div className="wrap hero-inner">
      <div className="hero-copy">
        <span className="stage-badge"><span aria-hidden="true" />{copy.hero.badge}</span>
        <h1>{copy.hero.first}<br /><span>{copy.hero.second}</span></h1>
        <p className="hero-description">{copy.hero.description}</p>
        <div className="hero-actions">
          <a className="button button-solid" href="#modes">{copy.hero.primary}
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </a>
          <a className="button button-outline" href="#development">{copy.hero.secondary}</a>
        </div>
        <p className="preview-note">{copy.hero.note}</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <svg className="ribbons" viewBox="0 0 560 510" preserveAspectRatio="none">
          <path fill="var(--ribbon-1)" d="M36 0H560V152H197C108 152 36 89 36 0Z"/>
          <path fill="var(--ribbon-2)" d="M560 38V510H26C103 352 319 359 380 207C419 108 504 60 560 38Z"/>
          <path fill="var(--ribbon-3)" d="M560 266V510H207C272 409 429 318 560 266Z"/>
        </svg>
        <span className="hero-mark" />
      </div>
    </div></section>
    <section className="modes-section wrap" id="modes">
      <div className="section-heading"><span className="eyebrow">{copy.modes.eyebrow}</span><h2>{copy.modes.title}</h2><p>{copy.modes.intro}</p></div>
      <div className="mode-grid">
        {(['ephemeral', 'managed'] as const).map((mode, index) => <article className={`mode-card ${mode}`} key={mode}>
          <div className="mode-top">
            <svg className="mode-symbol" aria-hidden="true" viewBox="0 0 24 24">
              {index === 0 ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> :
                <><path d="M2 20a6 6 0 1 1 12 0M17 14a5 5 0 0 1 5 5M16 4a4 4 0 1 1 0 8" /><circle cx="8" cy="8" r="4" /></>}
            </svg>
            <span className="planned-tag">{copy.modes.planned}</span>
          </div>
          <h3>{copy.modes[mode].title}</h3><p>{copy.modes[mode].intro}</p>
          <ul>{copy.modes[mode].points.map(point => <li key={point}>{point}</li>)}</ul>
        </article>)}
      </div>
    </section>
    <section className="principles wrap"><h2>{copy.principles.title}</h2><div className="principle-grid">{copy.principles.items.map(item => <article key={item.title}><span className="principle-rule" /><h3>{item.title}</h3><p>{item.text}</p></article>)}</div></section>
    <section className="development-section" id="development"><div className="wrap">
      <div className="development-top"><div><span className="eyebrow">{copy.progress.eyebrow}</span><h2>{copy.progress.title}</h2></div><p>{copy.progress.text}</p></div>
      <ol className="progress-list">{[[copy.progress.now, copy.progress.current], [copy.progress.next, copy.progress.nextTitle], [copy.progress.later, copy.progress.laterTitle]].map(([label, title], index) => <li className={index === 0 ? 'current' : ''} key={label}><span>{label}</span><h3>{title}</h3></li>)}</ol>
      <Link className="text-link" href="https://github.com/users/samirajaj/projects/1">{copy.progress.project}</Link>
      <BackendHealth copy={copy.health} />
    </div></section>
    <section className="faq wrap" id="faq">
      <h2>{copy.faq.title}</h2>
      <div>{copy.faq.items.map(({ question, answer }) => (
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>
      ))}</div>
    </section>
  </main>;
}
