import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isLocale, getDictionary } from '@sirr/i18n';
import { accountOrigin } from '@sirr/contracts';
import { RoomPanel } from '../../../components/direct-room-panel';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const copy = getDictionary(locale);
  return { title: copy.modes.ephemeral + ' · ' + copy.name, robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function Rooms({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale) || !accountOrigin(process.env)) notFound();
  return <RoomPanel locale={locale} />;
}
