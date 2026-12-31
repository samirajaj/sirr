'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Locale } from '@sirr/i18n';
import type { TextDevice, TextPage } from '@sirr/contracts';
import { deviceFor, pin, prepare, prepareVoice, openVoice, voiceFormats, readLine, verificationCode, type Device } from '../lib/text-device';
import { VoiceComposer } from './voice-composer';
import { VoicePlayer } from './voice-player';
import styles from './thread.module.css';

const labels = {
  ar: {
    back: 'الحسابات', title: 'محادثة خاصة', connecting: 'جارٍ فتح المحادثة…', wait: 'بانتظار الطرف الآخر',
    waiting: 'اطلب من الطرف الآخر فتح المحادثة على جهازه. ستظهر لكما عبارة تحقق واحدة.',
    verify: 'تحقّقا من الجهازين', compare: 'قارنا الرمز كاملًا عبر مكالمة أو وجهًا لوجه. إذا اختلف، أغلق المحادثة.',
    approve: 'الرمزان متطابقان', confirmed: 'بانتظار تأكيد الطرف الآخر', ready: 'تم التحقق من الجهازين',
    elsewhere: 'المحادثة مرتبطة بمتصفّح آخر', replace: 'ربط هذا المتصفّح', cancel: 'إلغاء',
    warning: 'استبدال الجهاز يوقف الوصول من المتصفّح السابق. ستحتاجان إلى مقارنة رمز جديد، وسيبدأ سجلّ جديد للطرفين. لا يمكن التراجع عن ذلك.',
    agree: 'بدء سجلّ جديد', empty: 'اكتب الرسالة الأولى', earlier: 'عرض الرسائل الأقدم', send: 'إرسال', sending: 'جارٍ الإرسال…',
    input: 'اكتب رسالة', retry: 'إعادة الإرسال', unsent: 'لم يصل تأكيد الحفظ. أعد المحاولة هنا لتجنّب تكرار الرسالة.',
    failed: 'تعذّر فتح المحادثة أو تغيّرت صلاحية الوصول. ارجع إلى الحسابات وتحقّق من تسجيل الدخول.',
    unreadable: 'تعذّر التحقّق من هذه الرسالة.', disconnect: 'انقطع الاتصال. جارٍ المحاولة…',
    note: 'للاختبار فقط. يحتفظ هذا المتصفّح بمفتاح السجل. مسح بياناته قد يفقدك الرسائل السابقة.',
    limit: 'حتى ٩٠ ثانية. يمكنك الاستماع قبل الإرسال.',
  },
  en: {
    back: 'Accounts', title: 'Private conversation', connecting: 'Opening conversation…', wait: 'Waiting for the other person',
    waiting: 'Ask the other person to open this conversation. You’ll both see a verification code.',
    verify: 'Check both devices', compare: 'Compare the entire code in person or on a trusted call. Close the chat if it differs.',
    approve: 'The codes match', confirmed: 'Waiting for the other person to confirm', ready: 'Both devices verified',
    elsewhere: 'Linked to another browser', replace: 'Link this browser', cancel: 'Cancel',
    warning: 'Replacing the device disconnects the previous browser. Both people must compare a new code and start a new history. This cannot be undone.',
    agree: 'Start a new history', empty: 'Write the first message', earlier: 'Load earlier messages', send: 'Send', sending: 'Sending…',
    input: 'Write a message', retry: 'Retry sending', unsent: 'Delivery is unconfirmed. Retry here to avoid sending a duplicate.',
    failed: 'Unable to open the conversation or access changed. Return to your account and check your sign-in.',
    unreadable: 'This message could not be verified.', disconnect: 'Connection interrupted. Retrying…',
    note: 'Test data only. This browser holds the history key. Clearing its data can cost you access to earlier messages.',
    limit: 'Up to 90 seconds. Listen before sending.',
  },
};

type Pair = TextDevice & { state: 'compare'; approved: boolean };
type Result = Pair | TextPage | { state: 'waiting' } | { state: 'elsewhere'; previous: string };
type Line = Awaited<ReturnType<typeof readLine>>;
type Controls = {
  approve(): void; replace(): void; earlier(): void; send(text: string): void;
  record(blob: Blob, signal: AbortSignal): Promise<'sent' | 'quota'>;
  play(line: Line, signal: AbortSignal): Promise<{ audio: Blob } | { error: 'corrupt' | 'denied' | 'failed' }>;
};
class AccessLost extends Error {}

export function TextChat({ locale, admin, target, csrf, close }: {
  locale: Locale; admin: boolean; target: string; csrf: string; close(): void;
}) {
  const t = labels[locale];
  const [stage, setStage] = useState<Result['state'] | 'loading' | 'failed'>('loading');
  const [code, setCode] = useState('');
  const [approved, setApproved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [retry, setRetry] = useState(false);
  const [offline, setOffline] = useState(false);
  const actions = useRef<Controls | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);

  useEffect(() => {
    const box = transcript.current;
    if (box && bottom.current) box.scrollTop = box.scrollHeight;
  }, [lines]);

  useEffect(() => {
    let ended = false, room = '', previous = '', local: Device, pair: TextDevice | undefined;
    let active = false, locked = false, timer: ReturnType<typeof setTimeout>;
    let seen: Line[] = [], envelope: Awaited<ReturnType<typeof prepare>> | undefined;
    let chain = Promise.resolve();
    const uploads = new WeakMap<Blob, Awaited<ReturnType<typeof prepareVoice>>>();
    const controller = new AbortController();
    const stop = () => { ended = true; controller.abort(); clearTimeout(timer); actions.current = null; };
    function fail() {
      if (ended) return;
      stop(); setStage('failed'); setLines([]); setCode(''); setDraft(''); setRetry(false);
    }
    const hide = () => fail();
    async function post(action: string, extra: Record<string, unknown> = {}, signal?: AbortSignal) {
      if (ended) throw new AccessLost();
      const response = await fetch('/api/v1/accounts', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]),
        headers: { 'Content-Type': action === 'voice-send' ? 'application/vnd.sirr.voice+json' : 'application/json',
          'X-Sirr-CSRF': csrf },
        body: JSON.stringify({ op: 'text', target, action, room, proof: local?.stored.proof, ...extra }),
      });
      if ([401,403,404].includes(response.status)) throw new AccessLost();
      if (!response.ok) throw Error();
      const data = await response.json();
      if (ended) throw new AccessLost();
      return data;
    }
    function run(task: () => Promise<void>) {
      chain = chain.then(async () => { if (!ended) await task(); }).catch(fail);
    }
    async function advance(result: Result, earlier = false) {
      if (ended) return;
      setOffline(false);
      if (result.state === 'elsewhere') { previous = result.previous; setStage(result.state); return; }
      if (result.state === 'waiting') {
        if (pair) throw new AccessLost();
        setStage('waiting'); return;
      }
      if (pair && (pair.id !== result.id || pair.peer !== result.peer || pair.key !== result.key)) throw new AccessLost();
      pair = { id: result.id, peer: result.peer, key: result.key };
      const fingerprint = await verificationCode(room, local, pair);
      if (ended) return;
      if (result.state === 'compare' || local.stored.pinned !== fingerprint) {
        if (active) throw new AccessLost();
        setApproved(result.state === 'compare' && result.approved && local.stored.pinned === fingerprint);
        setCode(fingerprint); setStage('compare'); return;
      }
      const received: Line[] = [];
      for (const item of result.messages) {
        if (seen.some(line => line.sequence === item.sequence)) continue;
        try { received.push(await readLine(room, local, pair, item)); }
        catch { received.push({ sequence: item.sequence, command: item.command, at: item.at, mine: false, text: t.unreadable, recording: undefined }); }
      }
      if (ended) return;
      if (!active || earlier || !seen.length) setMore(result.more);
      active = true;
      if (received.length) {
        seen = earlier ? [...received, ...seen] : [...seen, ...received];
        setLines(seen);
      }
      setStage('ready');
    }
    async function read(earlier = false) {
      const cursor = earlier ? { before: seen[0]?.sequence } : { after: seen.at(-1)?.sequence };
      await advance(await post('read', cursor), earlier);
    }
    function poll() {
      clearTimeout(timer);
      if (ended || previous) return;
      timer = setTimeout(() => run(async () => {
        if (!document.hidden) {
          try { await read(); }
          catch (err) { if (err instanceof AccessLost) throw err; setOffline(true); }
        }
        poll();
      }), document.hidden ? 6000 : active ? 2500 : 1700);
    }
    const visible = () => { if (!document.hidden && local && !previous) poll(); };
    actions.current = {
      approve: () => run(async () => {
        if (!pair) return;
        const fingerprint = await verificationCode(room, local, pair);
        await pin(local, fingerprint);
        await advance(await post('approve', { id: pair.id, peer: pair.peer }));
      }),
      replace: () => run(async () => {
        const replaced = await post('replace', { key: local.publicKey, previous });
        previous = ''; await advance(replaced); poll();
      }),
      earlier: () => run(async () => { bottom.current = false; await read(true); }),
      async record(blob, signal) {
        if (!active || !pair || ended || signal.aborted) throw Error();
        const upload = uploads.get(blob) ?? await prepareVoice(room, local, pair, blob);
        uploads.set(blob, upload);
        try {
          const ack = await post('voice-send', upload, signal);
          if (ack.state === 'quota') return 'quota';
          if (ack.state !== 'sent') throw new AccessLost();
          uploads.delete(blob);
          bottom.current = true;
          run(() => read());
          return 'sent';
        } catch (error) {
          if (error instanceof AccessLost) fail();
          throw error;
        }
      },
      async play(line, signal) {
        if (!active || !pair || ended || !line.recording) return { error: 'denied' };
        try {
          const result = await post('voice-load', { attachment: line.recording.attachment }, signal);
          if (result.state !== 'voice') throw new AccessLost();
          try { return { audio: await openVoice(local, pair, line.mine, line.recording, result.audio) }; }
          catch { return { error: 'corrupt' }; }
        } catch (error) {
          if (error instanceof AccessLost) { fail(); return { error: 'denied' }; }
          return { error: 'failed' };
        }
      },
      send(text) {
        if (locked || !active || !pair) return;
        locked = true; setBusy(true);
        run(async () => {
          try {
            envelope ??= await prepare(room, local, pair!, text);
            const ack = await post('send', envelope);
            if (ack.state !== 'sent') throw new AccessLost();
            envelope = undefined; bottom.current = true;
            setDraft(''); setRetry(false);
            await read();
          } catch (err) {
            if (err instanceof AccessLost) throw err;
            if (envelope) setRetry(true); else setOffline(true);
          } finally { locked = false; setBusy(false); }
        });
      },
    };
    run(async () => {
      const info = await post('locate');
      room = info.room;
      local = await deviceFor([room, admin ? 'admin' : 'member', info.generation].join(':'));
      await advance(await post('bind', { key: local.publicKey }));
      poll();
    });
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visible);
    return () => { stop(); window.removeEventListener('pagehide', hide); document.removeEventListener('visibilitychange', visible); };
  }, [target, admin, csrf, t]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft.trim() && !busy) actions.current?.send(draft.trim());
  };
  return <main className={styles.main} id="main" data-conversation="">
    <section className={styles.thread} aria-label={t.title}>
      <header className={styles.header}>
        <button className={styles.back} onClick={close}>{t.back}</button>
        <div><h1><bdi>{target}</bdi></h1><p>{stage === 'ready' ? t.ready : t.title}</p></div>
        <span className={styles.avatar} aria-hidden="true">{target.slice(0, 1).toUpperCase()}</span>
      </header>
      {stage === 'ready' ? <>
        <div ref={transcript} className={styles.log} role="log" aria-live="polite" onScroll={e => {
          const box = e.currentTarget;
          bottom.current = box.scrollHeight - box.clientHeight - box.scrollTop < 70;
        }}>
          {more && <button className={styles.back} onClick={() => actions.current?.earlier()}>{t.earlier}</button>}
          {!lines.length && <p className={styles.empty}>{t.empty}</p>}
          {lines.map(line => <article key={line.sequence} className={line.mine ? styles.mine : styles.theirs}>
            {line.recording ? <VoicePlayer scope={line.recording.attachment} locale={locale}
              loadVerified={signal => actions.current!.play(line, signal)} /> : <span dir="auto">{line.text}</span>}
            <time dateTime={line.at}>{new Date(line.at).toLocaleString(locale, { hour: '2-digit', minute: '2-digit' })}</time>
          </article>)}
        </div>
        {retry && <p role="alert" className={styles.alert}>{t.unsent}</p>}
        <form className={styles.bar} method="post" onSubmit={submit}>
          <textarea aria-label={t.input} placeholder={t.input} maxLength={1024} rows={1} value={draft} dir="auto"
            readOnly={busy || retry} onChange={event => setDraft(event.currentTarget.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
          <button type="submit" className="button button-solid" disabled={busy || !draft.trim()}>
            {busy ? t.sending : retry ? t.retry : t.send}
          </button>
        </form>
        <div className={styles.voice}>
          <VoiceComposer scope={target} locale={locale} maxSeconds={90} maxPlaintextBytes={490_000} receiverFormats={voiceFormats}
            sendEncrypted={(blob, signal) => actions.current!.record(blob, signal)} />
          <small>{t.limit}</small>
        </div>
      </> : <div className={styles.center}>
        {stage === 'loading' && <p role="status">{t.connecting}</p>}
        {stage === 'failed' && <p role="alert">{t.failed}</p>}
        {stage === 'waiting' && <><h2>{t.wait}</h2><p>{t.waiting}</p></>}
        {stage === 'compare' && <>
          <h2>{t.verify}</h2><p>{t.compare}</p>
          <code dir="ltr" data-comparison="true">{code}</code>
          {approved ? <p role="status">{t.confirmed}</p> :
            <button className="button button-solid" onClick={() => actions.current?.approve()}>{t.approve}</button>}
        </>}
        {stage === 'elsewhere' && <>
          <h2>{t.elsewhere}</h2><p>{t.warning}</p>
          {confirm ? <><button className="button button-solid" onClick={() => actions.current?.replace()}>{t.agree}</button>
            <button className={styles.back} onClick={() => setConfirm(false)}>{t.cancel}</button></> :
            <button className="button button-outline" onClick={() => setConfirm(true)}>{t.replace}</button>}
        </>}
      </div>}
      {offline && <p className={styles.alert} role="status">{t.disconnect}</p>}
      <p className={styles.note}>{t.note}</p>
    </section>
  </main>;
}
