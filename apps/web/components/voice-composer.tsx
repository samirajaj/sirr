'use client';

import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@sirr/i18n';
import styles from './voice-composer.module.css';

const labels = {
  en: {
    record: 'Record voice message', pending: 'Waiting for microphone access', recording: 'Recording',
    stop: 'Stop', cancel: 'Cancel', send: 'Send', sending: 'Sending', preview: 'Preview recording',
    denied: 'Allow microphone access in your browser, then try again.',
    unavailable: 'Check your microphone and try again.',
    unsupported: 'This browser cannot record a supported audio format.',
    quota: 'The recording exceeds the available space. Try a shorter message.',
    failed: 'Could not send the recording. Try again or cancel.',
  },
  ar: {
    record: 'تسجيل رسالة صوتية', pending: 'بانتظار إذن الميكروفون', recording: 'جارٍ التسجيل',
    stop: 'إيقاف', cancel: 'إلغاء', send: 'إرسال', sending: 'جارٍ الإرسال', preview: 'معاينة التسجيل',
    denied: 'اسمح باستخدام الميكروفون في المتصفح ثم حاول مجددًا.',
    unavailable: 'تحقّق من الميكروفون وحاول مجددًا.',
    unsupported: 'لا يدعم هذا المتصفح تنسيقًا مناسبًا للتسجيل.',
    quota: 'يتجاوز التسجيل المساحة المتاحة. جرّب رسالة أقصر.',
    failed: 'تعذّر إرسال التسجيل. أعد المحاولة أو ألغِ التسجيل.',
  },
} as const;

type Phase = 'idle' | 'pending' | 'recording' | 'preview' | 'sending';
type Failure = 'denied' | 'unavailable' | 'unsupported' | 'quota' | 'failed';
type Props = {
  locale: Locale;
  scope: string;
  receiverFormats: readonly string[];
  // The caller deducts format overhead and must encrypt locally before any transfer.
  maxPlaintextBytes: number;
  maxSeconds?: number;
  sendEncrypted: (recording: Blob, signal: AbortSignal) => Promise<'sent' | 'quota'>;
};

export function VoiceComposer(props: Props) {
  return <ScopedComposer key={props.scope} {...props} />;
}

function ScopedComposer({ locale, maxPlaintextBytes, maxSeconds = 600, sendEncrypted, receiverFormats }: Props) {
  const copy = labels[locale];
  const [phase, setPhase] = useState<Phase>('idle');
  const [failure, setFailure] = useState<Failure>();
  const [seconds, setSeconds] = useState(0);
  const [preview, setPreview] = useState<{ blob: Blob; url: string }>();
  const active = useRef<AbortController | null>(null);
  const stop = useRef<() => void>(() => {});
  const sending = useRef(false);

  useEffect(() => () => active.current?.abort(), []);

  function clear(reason?: Failure) {
    active.current?.abort();
    active.current = null;
    sending.current = false;
    setSeconds(0);
    setPreview(undefined);
    setFailure(reason);
    setPhase('idle');
  }

  async function start() {
    if (active.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return clear('unsupported');
    // The cross-engine trial found Firefox Ogg seekable where its WebM timed out.
    const mimeType = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2']
      .find(type => receiverFormats.includes(type) && MediaRecorder.isTypeSupported(type) &&
        document.createElement('audio').canPlayType(type));
    if (!mimeType) return clear('unsupported');
    if (!Number.isSafeInteger(maxPlaintextBytes) || maxPlaintextBytes < 1) return clear('quota');
    const budget = Math.min(5_000_000, maxPlaintextBytes);
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    setFailure(undefined);
    setPhase('pending');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach(track => track.stop());
      if (signal.aborted) return release();
      signal.addEventListener('abort', release, { once: true });
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
      let size = 0;
      const chunks: Blob[] = [];
      const started = performance.now();
      const finish = () => {
        if (recorder.state === 'recording') recorder.stop();
      };
      stop.current = finish;
      const clock = window.setInterval(() => {
        const elapsed = Math.floor((performance.now() - started) / 1000);
        setSeconds(Math.min(elapsed, maxSeconds));
        if (elapsed >= maxSeconds) finish();
      }, 250);
      signal.addEventListener('abort', () => {
        clearInterval(clock);
        finish();
        chunks.length = 0;
        stop.current = () => {};
      }, { once: true });
      const interrupt = () => { if (!signal.aborted) clear('unavailable'); };
      stream.getAudioTracks().forEach(track => track.addEventListener('ended', interrupt, { signal }));
      recorder.onerror = interrupt;
      recorder.ondataavailable = event => {
        if (signal.aborted || !event.data.size) return;
        size += event.data.size;
        if (size > budget) return clear('quota');
        chunks.push(event.data);
      };
      recorder.onstop = () => {
        clearInterval(clock);
        release();
        if (signal.aborted) return;
        if (!size) return clear('unavailable');
        const blob = new Blob(chunks, { type: recorder.mimeType });
        chunks.length = 0;
        const url = URL.createObjectURL(blob);
        signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true });
        setPreview({ blob, url });
        setPhase('preview');
      };
      recorder.start(1000);
      setPhase('recording');
    } catch (error) {
      if (!signal.aborted) clear(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    }
  }

  async function submit() {
    const signal = active.current?.signal;
    if (!preview || !signal || sending.current) return;
    if (!Number.isSafeInteger(maxPlaintextBytes) || preview.blob.size > maxPlaintextBytes) return clear('quota');
    sending.current = true;
    setFailure(undefined);
    setPhase('sending');
    try {
      const result = await sendEncrypted(preview.blob, signal);
      if (!signal.aborted) clear(result === 'quota' ? 'quota' : undefined);
    } catch {
      if (signal.aborted) return;
      sending.current = false;
      setFailure('failed');
      setPhase('preview');
    }
  }

  return <section className={styles.composer} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} aria-label={copy.record}>
    {phase === 'idle' && <button type="button" onClick={start}>{copy.record}</button>}
    {phase === 'pending' && <span role="status">{copy.pending}</span>}
    {phase === 'recording' && <>
      <span role="status" className={styles.live}>{copy.recording}</span>
      <time dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>
      <button type="button" onClick={() => stop.current()}>{copy.stop}</button>
    </>}
    {preview && <>
      <audio controls src={preview.url} aria-label={copy.preview} />
      <button type="button" onClick={submit} disabled={phase === 'sending'}>{phase === 'sending' ? copy.sending : copy.send}</button>
    </>}
    {phase !== 'idle' && phase !== 'sending' &&
      <button type="button" className={styles.cancel} onClick={() => clear()}>{copy.cancel}</button>}
    {failure && <span role="alert">{copy[failure]}</span>}
  </section>;
}
