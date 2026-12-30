'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { roomErrors, type Locale } from '@sirr/i18n';
import styles from './room-creator.module.css';

const labels = {
  en: {
    title: 'Create a temporary room', address: 'Email for verification', send: 'Email a code',
    code: 'Eight-digit code', duration: 'Room lifetime in minutes', create: 'Create room',
    remaining: 'Time left', invitation: 'Invitation for your guests', end: 'End room',
    help: 'Share the invitation privately. Only this tab can end the room early.',
    reset: 'Start over', done: 'This room has ended.', error: 'Check your connection and try again.',
  },
  ar: {
    title: 'إنشاء غرفة مؤقتة', address: 'البريد الإلكتروني للتحقق', send: 'إرسال رمز التحقّق',
    code: 'رمز من ثمانية أرقام', duration: 'مدة الغرفة بالدقائق', create: 'إنشاء الغرفة',
    remaining: 'الوقت المتبقي', invitation: 'دعوة الضيوف', end: 'إنهاء الغرفة',
    help: 'شارك الدعوة على انفراد. يمكنك إنهاء الغرفة مبكرًا من هذا التبويب وحده.',
    reset: 'البدء من جديد', done: 'انتهت الغرفة.', error: 'تحقّق من اتصالك وحاول مجددًا.',
  },
};

type Room = { id: string; invitation: string; owner: string; lifetimeMs: number };
type Step = 'mail' | 'verify' | 'create' | 'active' | 'ended';

// The capability stays in memory. The owner proof is never rendered.
export function RoomCreator({ locale, renderRoom, onActiveChange }: {
  locale: Locale;
  onActiveChange?: (active: boolean) => void;
  renderRoom?: (access: { invitation: string; owner: string; seconds: number; end: () => void; busy: boolean; error: string }) => ReactNode;
}) {
  const copy = labels[locale];
  const [step, setStep] = useState<Step>('mail');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const secret = useRef('');
  const [invitation, setInvitation] = useState('');
  const deadline = useRef(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => { onActiveChange?.(step === 'active'); }, [step, onActiveChange]);

  function clear(next: Step) {
    request.current?.abort();
    request.current = null;
    secret.current = '';
    setInvitation('');
    setError('');
    setBusy(false);
    setStep(next);
  }

  useEffect(() => {
    const hide = () => clear('mail');
    window.addEventListener('pagehide', hide);
    return () => {
      window.removeEventListener('pagehide', hide);
      request.current?.abort();
      secret.current = '';
    };
  }, []);

  useEffect(() => {
    if (step !== 'active') return;
    const tick = () => {
      const remaining = Math.ceil((deadline.current - performance.now()) / 1000);
      if (remaining <= 0) clear('ended');
      else setSeconds(remaining);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [step]);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (request.current) return;
    const data = new FormData(event?.currentTarget);
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    async function post(path: string, input: object) {
      const response = await fetch('/api/v1/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
        signal: controller.signal, cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
      });
      const result = response.status === 204 ? {} : await response.json();
      controller.signal.throwIfAborted();
      if (!response.ok) throw result.code;
      return result;
    }
    try {
      if (step === 'mail') {
        secret.current = (await post('verification/challenges', { mailbox: data.get('mailbox') })).challenge;
        setStep('verify');
      } else if (step === 'active') {
        await post('rooms/' + invitation.split('.')[0] + '/end', { owner: secret.current });
        clear('ended');
      } else {
        if (step === 'verify') {
          secret.current = (await post('verification/grants', { challenge: secret.current, code: data.get('code') })).grant;
          setStep('create');
        }
        const started = performance.now();
        const room: Room = await post('rooms', { grant: secret.current, minutes: Number(data.get('minutes')) });
        deadline.current = started + room.lifetimeMs;
        secret.current = room.owner;
        setInvitation(room.id + '.' + room.invitation);
        setStep('active');
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason === 'ENDED') return clear('ended');
      setError(typeof reason === 'string' && Object.hasOwn(roomErrors[locale], reason)
        ? roomErrors[locale][reason as keyof typeof roomErrors.en] : copy.error);
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }

  if (step === 'active' && renderRoom) {
    return renderRoom({ invitation, owner: secret.current, seconds, end: () => void submit(), busy, error });
  }
  return <section className={styles.room} lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
    <h2>{step === 'active' ? copy.remaining : step === 'ended' ? copy.done : copy.title}</h2>
    <form onSubmit={submit} autoComplete="off">
      {step === 'mail' && <label>{copy.address}<input required name="mailbox" dir="ltr" type="email" maxLength={254} /></label>}
      {step === 'verify' && <label>{copy.code}<input required name="code" dir="ltr" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} /></label>}
      {(step === 'verify' || step === 'create') && <label>{copy.duration}
        <input required dir="ltr" type="number" min={5} max={1440} defaultValue={60} name="minutes" />
      </label>}
      {step === 'active' && <>
        <time dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>
        <label>{copy.invitation}<textarea readOnly dir="ltr" value={invitation} onFocus={e => e.target.select()} /></label>
        <p>{copy.help}</p>
      </>}
      {error && <p role="alert">{error}</p>}
      {step === 'ended' && <button type="button" onClick={() => clear('mail')}>{copy.reset}</button>}
      {step !== 'ended' && <button disabled={busy} type="submit">{step === 'mail' ? copy.send : step === 'active' ? copy.end : copy.create}</button>}
      {step !== 'mail' && step !== 'active' && <button disabled={busy} type="button" onClick={() => clear('mail')}>{copy.reset}</button>}
    </form>
  </section>;
}
