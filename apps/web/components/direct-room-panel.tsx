'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { Locale } from '@sirr/i18n';
import { DirectRoom, type Snapshot } from '../lib/direct-room';
import { parseSignal } from '../lib/direct-signal';
import styles from './thread.module.css';
import room from './direct-room.module.css';

const copy = {
  ar: {
    title: 'غرفة مؤقتة', leave: 'مغادرة', close: 'إنهاء الغرفة', back: 'الحسابات', home: 'الرئيسية',
    intro: 'تجربة خاصة على شبكة محلية واحدة. أبقِ هذه الصفحة مفتوحة، فالمحادثة تمرّ عبر متصفّح المضيف وتنتهي بخروجه.',
    caution: 'للاختبار فقط. قد تكشف الدعوة أو الاستجابة معلومات عن شبكتك للطرف الآخر. شاركهما مع شخص تثق به فقط.',
    duration: 'مدّة الغرفة', unit: 'دقيقة', start: 'ابدأ الغرفة', invite: 'دعوة ضيف', join: 'الانضمام إلى الغرفة',
    link: 'رابط الدعوة', answer: 'رمز الرد', accept: 'توصيل الضيف', cancel: 'إلغاء', copied: 'تم النسخ', copy: 'نسخ',
    preparing: 'جارٍ إعداد الاتصال…', hosting: 'ادعُ أول ضيف', first: 'أنشئ رابطًا مستقلًا لكل ضيف. تتّسع الغرفة لثمانية أشخاص مع المضيف.',
    give: 'شارك هذا الرابط مع ضيف واحد، ثم الصق رمز الرد الذي سيرسله إليك. أمامكما ثلاث دقائق لإتمام الاتصال.',
    return: 'انسخ رمز الرد وأرسله للمضيف عبر قناة موثوقة. أبقِ الصفحة مفتوحة حتى يُدخله المضيف.',
    compare: 'قارنا الرمز كاملًا عبر مكالمة موثوقة أو وجهًا لوجه. ألغِ الاتصال إن اختلف الرمزان.',
    match: 'الرمزان متطابقان', waiting: 'بانتظار موافقة الطرف الآخر…', connecting: 'جارٍ الاتصال بالضيف…',
    guest: 'ضيف', owner: 'المضيف', you: 'أنت', people: 'المشاركون', send: 'إرسال', input: 'اكتب رسالة',
    ended: 'أُغلقت الغرفة', expired: 'انتهت مدّة الغرفة', cleared: 'مُسحت المحادثة من هذه الصفحة. لا يمكن استعادة السجل أو حذف النسخ التي احتفظ بها المشاركون.',
    failed: 'تعذّر الاتصال أو انقطع. تأكّد من أن الجهازين على الشبكة المحلية نفسها، ثم استخدم دعوة جديدة.',
    invalid: 'الرمز غير صالح أو انتهت صلاحيته. تحقّق من نسخ الرمز كاملًا ومن ساعة الجهاز.',
    signIn: 'تعذّر بدء الغرفة. تحقّق من تسجيل الدخول ودعم المتصفّح للاتصال المباشر.',
    select: 'تعذّر النسخ التلقائي. حدّد النص وانسخه يدويًا.', live: 'تظهر آخر ١٠٠ رسالة أثناء اتصالك فقط.',
    empty: 'تم الاتصال. اكتب أول رسالة.', confirm: 'إنهاء الغرفة للجميع؟', minutes: 'الوقت المتبقي',
  },
  en: {
    title: 'Temporary room', leave: 'Leave', close: 'End room', back: 'Accounts', home: 'Home',
    intro: 'Private trial on the same local network. Keep this page open. Messages pass through the host’s browser and the room ends when they leave.',
    caution: 'Test data only. Invitations and replies can reveal network information to the other person. Share only with someone you trust.',
    duration: 'Room duration', unit: 'minutes', start: 'Start room', invite: 'Invite a guest', join: 'Join room',
    link: 'Invitation link', answer: 'Reply code', accept: 'Connect guest', cancel: 'Cancel', copied: 'Copied', copy: 'Copy',
    preparing: 'Preparing the connection…', hosting: 'Invite your first guest', first: 'Create a separate link for each guest. Up to eight people can join, including the host.',
    give: 'Share this link with one guest, then paste the reply code they send back. Complete the connection within three minutes.',
    return: 'Copy this reply code and send it privately to the host. Keep this page open while they enter it.',
    compare: 'Compare the entire code in person or on a trusted call. Cancel if the codes differ.',
    match: 'The codes match', waiting: 'Waiting for the other person to confirm…', connecting: 'Connecting to the guest…',
    guest: 'Guest', owner: 'Host', you: 'You', people: 'Participants', send: 'Send', input: 'Write a message',
    ended: 'Room closed', expired: 'Time is up', cleared: 'The conversation was cleared from this page. History cannot be restored. Participants can still keep copies.',
    failed: 'Connection failed or was interrupted. Check that both devices share a local network and use a new invitation.',
    invalid: 'Invalid or expired code. Check that you copied the whole code and that your clock is correct.',
    signIn: 'Could not start the room. Check your sign-in and browser support for direct connections.',
    select: 'Could not copy. Select the text and copy it manually.', live: 'Only the last 100 messages from your time here are shown.',
    empty: 'Connected. Write the first message.', confirm: 'End the room for everyone?', minutes: 'Time remaining',
  },
};

export function RoomPanel({ locale, host }: { locale: Locale; host?: { csrf: string; back(): void } }) {
  const t = copy[locale];
  const [view, setView] = useState<Snapshot>();
  const [minutes, setMinutes] = useState(60);
  const [input, setInput] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = useRef<DirectRoom | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const live = useRef(false);
  const bottom = useRef(true);
  const step = view?.pending;

  useEffect(() => {
    live.current = true;
    if (!host && location.hash) {
      const fragment = location.hash;
      history.replaceState(history.state, '', location.pathname);
      if (fragment.startsWith('#join=') && fragment.length <= 12006) setInput(fragment.slice(6));
      else setError(t.invalid);
    }
    function stop() {
      live.current = false;
      session.current?.end();
      session.current = null;
      setInput(''); setDraft('');
    }
    const restore = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', restore);
    return () => {
      stop();
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  useEffect(() => {
    const box = transcript.current;
    if (bottom.current && box) box.scrollTop = box.scrollHeight;
  }, [view?.lines, step?.phase]);
  useEffect(() => {
    if (!view) return;
    setCopied(false); setInput(''); setError('');
    if (view?.ended) setDraft('');
  }, [step?.phase, view?.ended]);

  async function begin() {
    if (busy || session.current) return;
    setError(''); setBusy(true);
    try {
      if (!window.RTCPeerConnection || !window.isSecureContext) throw Error();
      const offer = input.trim().split('#join=').at(-1)!;
      let ends: number;
      if (host) {
        const response = await fetch('/api/v1/accounts', {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json', 'X-Sirr-CSRF': host.csrf },
          body: JSON.stringify({ op: 'trial-clock', minutes }),
        });
        if (!response.ok) throw Error();
        ends = (await response.json()).ends;
        if (!Number.isSafeInteger(ends)) throw Error();
      } else ends = parseSignal(offer, 'offer').ends;
      if (!live.current) return;
      session.current = new DirectRoom(!!host, ends, setView);
      if (!host) await session.current.join(offer);
    } catch {
      if (session.current) session.current.end('connection');
      else setError(host ? t.signIn : t.invalid);
    } finally { setBusy(false); }
  }

  const send = () => {
    if (session.current?.send(draft.trim())) { setDraft(''); bottom.current = true; }
  };
  const shared = step?.phase === 'invite' ? location.origin + '/' + locale + '/rooms#join=' + step.value :
    step?.phase === 'answer' ? step.value : '';
  const count = view?.count ?? 0;
  const seconds = view?.seconds ?? 0;
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  const label = (id: number) => id === view?.me ? t.you : id === 0 ? t.owner : t.guest + ' ' + id;
  const field = <label className={room.field}>{host ? t.answer : t.link}
    <textarea autoComplete="off" autoCorrect="off" spellCheck={false} rows={2} dir="ltr" maxLength={12100}
      value={input} onChange={event => { setInput(event.currentTarget.value); setError(''); }} />
  </label>;
  const back = host ? <button className={styles.back} onClick={host.back}>{t.back}</button> :
    <a className={styles.back} href={'/' + locale}>{t.home}</a>;
  const invite = <button className="button button-outline" disabled={count >= 8}
    onClick={() => session.current?.invite().catch(() => setError(t.failed))}>{t.invite}</button>;

  return <main className={styles.main} id="main" data-conversation="">
    <section className={styles.thread} aria-label={t.title}>
      <header className={styles.header}>
        {!view || view.ended ? back :
          <button className={styles.back} onClick={() => host ? setConfirm(!confirm) : session.current?.end()}>
            {host ? confirm ? t.cancel : t.close : t.leave}
          </button>}
        <div><h1>{t.title}</h1>
          {view && !view.ended && <p>{t.people} <b data-count={count}>{count}</b> · <time dir="ltr" aria-label={t.minutes}>{clock}</time></p>}
        </div>
      </header>
      {!view ? <div className={styles.center}>
        <p>{t.intro}</p>
        {host ? <label className={room.field}>{t.duration}
          <select value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
            {[5, 15, 30, 60, 120, 1440].map(n => <option key={n} value={n}>{n} {t.unit}</option>)}
          </select>
        </label> : field}
        <p className={styles.note}>{t.caution}</p>
        <button className="button button-solid" disabled={busy || (!host && !input.trim())} onClick={begin}>
          {busy ? t.preparing : host ? t.start : t.join}
        </button>
      </div> : view.ended ? <div className={styles.center}>
        <h2>{view.ended === 'expired' ? t.expired : t.ended}</h2>
        {view.ended === 'connection' && <p role="alert">{t.failed}</p>}
        <p>{t.cleared}</p>
      </div> : confirm ? <div className={styles.center}>
        <h2>{t.confirm}</h2>
        <button className="button button-solid" onClick={() => session.current?.end()}>{t.close}</button>
      </div> : step ? <div className={styles.center}>
        {step.phase === 'preparing' && <p role="status">{t.preparing}</p>}
        {step.phase === 'connecting' && <p role="status">{t.connecting}</p>}
        {step.phase === 'approved' && <p role="status">{t.waiting}</p>}
        {shared && <>
          <p>{host ? t.give : t.return}</p>
          <label className={room.field}>{host ? t.link : t.answer}
            <textarea rows={2} readOnly dir="ltr" value={shared} onFocus={event => event.currentTarget.select()} />
          </label>
          <button className="button button-outline" onClick={async () => {
            try { await navigator.clipboard.writeText(shared); setCopied(true); }
            catch { setError(t.select); }
          }}>{copied ? t.copied : t.copy}</button>
          {host && shared.length < 1900 && <details className={room.qr}>
            <summary>{locale === 'ar' ? 'عرض رمز QR' : 'Show QR code'}</summary>
            <QRCodeSVG value={shared} size={350} level="L" marginSize={4} />
          </details>}
          {host && <>{field}
            <button className="button button-solid" disabled={!input.trim()}
              onClick={() => session.current?.accept(input.trim()).catch(() => setError(t.invalid))}>{t.accept}</button>
          </>}
        </>}
        {step.phase === 'check' && <>
          <p>{t.compare}</p>
          <code dir="ltr" data-comparison="true">{step.value}</code>
          <button className="button button-solid" onClick={() => session.current?.approve()}>{t.match}</button>
        </>}
        <button className={styles.back} onClick={() => session.current?.cancel()}>{t.cancel}</button>
      </div> : count < 2 ? <div className={styles.center}>
        {host ? <><h2>{t.hosting}</h2><p>{t.first}</p>{invite}</> : <p>{t.connecting}</p>}
      </div> : <>
        {host && count < 8 && <div className={room.more}>{invite}</div>}
        <div className={styles.log} ref={transcript} role="log" aria-live="polite" onScroll={e => {
          const box = e.currentTarget;
          bottom.current = box.scrollHeight - box.clientHeight - box.scrollTop < 70;
        }}>
          {!view.lines.length && <p className={styles.empty}>{t.empty}</p>}
          {view.lines.map(line => <article key={line.id} className={line.sender === view.me ? styles.mine : styles.theirs}>
            <small>{label(line.sender)}</small><span dir="auto">{line.text}</span>
          </article>)}
        </div>
        <form className={styles.bar} method="post" onSubmit={event => { event.preventDefault(); send(); }}>
          <textarea aria-label={t.input} placeholder={t.input} rows={1} maxLength={1024} value={draft} dir="auto"
            onChange={e => setDraft(e.currentTarget.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <button type="submit" className="button button-solid" disabled={!draft.trim()}>{t.send}</button>
        </form>
        <p className={styles.note}>{t.live}</p>
      </>}
      {(error || view?.error) && <p className={styles.alert} role="alert">{error || t.failed}</p>}
    </section>
  </main>;
}
