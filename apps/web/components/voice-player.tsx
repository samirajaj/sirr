'use client';

import type { Locale } from '@sirr/i18n';
import { useEffect, useRef, useState } from 'react';
import styles from './voice-composer.module.css';

type Failure = 'denied' | 'corrupt' | 'unsupported' | 'failed';
type Playback = { audio: Blob } | { error: Failure };
type Props = {
  locale: Locale;
  // Change scope on account, device generation, conversation or object change.
  scope: string;
  loadVerified: (signal: AbortSignal) => Promise<Playback>;
};

const labels = {
  en: {
    open: 'Load voice message', loading: 'Loading voice message', recording: 'Voice message',
    denied: 'You no longer have access to this recording.',
    corrupt: 'The recording could not be verified. Ask the sender to resend it.',
    unsupported: 'Your browser cannot play this recording.',
    failed: 'Could not load the recording. Check your connection and retry.',
  },
  ar: {
    open: 'تحميل الرسالة الصوتية', loading: 'جارٍ تحميل الرسالة الصوتية', recording: 'رسالة صوتية',
    denied: 'لم تعد تملك صلاحية الوصول إلى هذا التسجيل.',
    corrupt: 'تعذّر التحقّق من التسجيل. اطلب من المرسل إعادة إرساله.',
    unsupported: 'يتعذّر تشغيل هذا التسجيل في متصفّحك.',
    failed: 'تعذّر تحميل التسجيل. تحقّق من اتصالك وحاول مجددًا.',
  },
} as const;

export function VoicePlayer(props: Props) {
  return <ScopedPlayer key={props.scope} {...props} />;
}

function ScopedPlayer({ locale, loadVerified }: Props) {
  const copy = labels[locale];
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<Failure>();
  const [loading, setLoading] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  function fail(reason: Failure) {
    current.current?.abort();
    current.current = null;
    setUrl(undefined);
    setLoading(false);
    setError(reason);
  }

  async function load() {
    if (current.current) return;
    current.current = new AbortController();
    const { signal } = current.current;
    setError(undefined);
    setLoading(true);
    try {
      const result = await loadVerified(signal);
      if (signal.aborted) return;
      if ('error' in result) return fail(result.error);
      const { audio } = result;
      if (audio.size === 0 || audio.size > 5_000_000) return fail('corrupt');
      if (!['audio/webm', 'audio/ogg', 'audio/mp4'].includes(audio.type.split(';')[0] ?? '') ||
          !document.createElement('audio').canPlayType(audio.type)) return fail('unsupported');
      const src = URL.createObjectURL(audio);
      signal.addEventListener('abort', () => URL.revokeObjectURL(src), { once: true });
      setUrl(src);
      setLoading(false);
    } catch {
      if (!signal.aborted) fail('failed');
    }
  }

  return <div className={styles.composer} dir={locale === 'ar' ? 'rtl' : 'ltr'} lang={locale}>
    {url
      ? <audio src={url} controls aria-label={copy.recording} onError={() => fail('unsupported')} />
      : <button type="button" onClick={load} disabled={loading}>{loading ? copy.loading : copy.open}</button>}
    {error && <span role="alert">{copy[error]}</span>}
  </div>;
}
