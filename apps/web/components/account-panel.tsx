'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { QRCodeSVG } from 'qrcode.react';
import dynamic from 'next/dynamic';
import { accountCopy, type Locale } from '@sirr/i18n';
import type { AccountView } from '@sirr/contracts';
import styles from './account-panel.module.css';

const TextChat = dynamic(() => import('./text-chat').then(m => m.TextChat), { ssr: false });
const RoomPanel = dynamic(() => import('./direct-room-panel').then(m => m.RoomPanel), { ssr: false });

type Command = 'disable' | 'enable' | 'reset';
type OtpRequest = { challenge: string; uri?: string; seed?: string };
type ApiReply = { csrf?: string; recoveryCodes?: string[] } & (AccountView | { otp: OtpRequest } | { register: PublicKeyCredentialCreationOptionsJSON }
  | { authenticate: PublicKeyCredentialRequestOptionsJSON });
class Limited extends Error {}
class InvalidCode extends Error {}

async function request(payload: Record<string, unknown>, csrf: string): Promise<ApiReply> {
  const response = await fetch('/api/v1/accounts', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Sirr-CSRF': csrf },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000),
  });
  if (response.status === 429) throw new Limited();
  if (response.status === 422) throw new InvalidCode();
  if (!response.ok) throw new Error();
  return response.json();
}

export function AccountPanel({ locale, origin }: { locale: Locale; origin: string }) {
  const copy = accountCopy[locale];
  const [view, setView] = useState<AccountView>();
  const [chat, setChat] = useState('');
  const [hosting, setHosting] = useState(false);
  const [setup, setSetup] = useState(false);
  const [recover, setRecover] = useState(false);
  const [otp, setOtp] = useState<(OtpRequest & { target: string })>();
  const [codes, setCodes] = useState<string[]>();
  const [method, setMethod] = useState<'passkey' | 'totp'>('totp');
  const configuring = setup || recover;
  const [failures, setFailures] = useState(0);
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<{ login: string; value: string }>();
  const [confirm, setConfirm] = useState<{ op: Command; target: string }>();
  const proof = useRef('');
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const guest = view?.state === 'guest';
  const changing = view?.state === 'change';

  useEffect(() => {
    if (window.location.origin === origin) {
      if (!started.current) {
        started.current = true;
        void run('start');
      }
      const readMode = () => {
        setSetup(window.location.hash === '#setup');
        setRecover(window.location.hash === '#recover');
        setOtp(undefined); setCodes(undefined); setError(''); setNotice('');
      };
      readMode();
      window.addEventListener('hashchange', readMode);
      return () => window.removeEventListener('hashchange', readMode);
    }
    else { setBusy(false); setError(copy.unavailable); }
  }, [origin]);
  useEffect(() => {
    if (!secret) return;
    const hide = () => setSecret(undefined);
    const timer = setTimeout(hide, 60_000);
    window.addEventListener('pagehide', hide);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', hide); };
  }, [secret]);
  useEffect(() => {
    const hide = () => { setCodes(undefined); setOtp(undefined); };
    window.addEventListener('pagehide', hide);
    const reload = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', reload);
    return () => { window.removeEventListener('pageshow', reload); window.removeEventListener('pagehide', hide); };
  }, []);

  async function run(op: string, fields: Record<string, string> = {}) {
    setBusy(true); setNotice(''); setError(''); setSecret(undefined);
    try {
      if (!proof.current && op !== 'start') {
        const session = await request({ op: 'start' }, '');
        if (!session.csrf || !('state' in session) || session.state !== 'guest') throw new Error();
        proof.current = session.csrf;
      }
      const post = (body: Record<string, unknown>) => request(body, proof.current);
      const payload = op === 'setup' && method === 'passkey'
        ? { op, code: fields.code, method } : { op, ...fields };
      let result = await post(payload);
      if ('otp' in result) {
        setOtp({ ...result.otp, target: fields.target ?? '' }); setFailures(0);
        setConfirm(undefined); heading.current?.focus();
        return;
      }
      if ('register' in result) {
        const response = await startRegistration({ optionsJSON: result.register });
        result = await post({ op: 'register', response, password: fields.password });
      } else if ('authenticate' in result) {
        const response = await startAuthentication({ optionsJSON: result.authenticate });
        result = await post({ op: 'assert', response });
      }
      if (!('state' in result)) throw new Error();
      if (result.csrf) proof.current = result.csrf;
      setOtp(undefined);
      const target = otp?.target || fields.target;
      if (result.recoveryCodes) {
        setCodes(result.recoveryCodes);
        setNotice((recover ? copy.replaced : copy.created) + (otp?.uri ? ' ' + copy.nextCode : ''));
      }
      if (result.state === 'admin') {
        if (result.temporary && target) setSecret({ login: target, value: result.temporary });
        setView({ state: 'admin', accounts: result.accounts });
      } else setView(result.state === 'guest' ? { state: 'guest' } : result);
      if (op === 'logout') { proof.current = ''; setNotice(copy.signedOut); }
      if (op === 'change') setNotice(copy.changed);
      if (op !== 'start' || result.state !== 'guest') {
        setSetup(false); setRecover(false);
        if (window.location.hash === '#setup' || window.location.hash === '#recover') history.replaceState(history.state, '', location.pathname);
      }
      setConfirm(undefined);
      if (op !== 'start') heading.current?.focus();
    } catch (reason) {
      if (op === 'otp' && !(reason instanceof Limited)) {
        const retry = reason instanceof InvalidCode && failures < 4;
        setFailures(n => n + 1);
        if (!retry) setOtp(undefined);
        setError(retry ? copy.otpError : copy.otpExpired);
      } else {
        const cancelled = reason instanceof Error && reason.name === 'NotAllowedError';
        setError(reason instanceof Limited ? copy.limited : op === 'start' ? copy.unavailable :
          op === 'recover' ? copy.recoveryError : op === 'setup' ? (cancelled ? copy.keyCancelled : copy.setupFailed) : copy.failed);
      }
    } finally { setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    if (otp) {
      void run('otp', { otp: value('otp'), challenge: otp.challenge });
    } else if (view?.state === 'admin') {
      void run('provision', { target: value('name').toLowerCase() });
    } else {
      const password = String(data.get('password'));
      if ((setup || changing) && password !== data.get('confirm')) { setError(copy.mismatch); return; }
      if (setup) void run('setup', { code: value('code'), password, method });
      else if (recover) void run('recover', { recovery: value('recovery'), password, method });
      else if (changing) void run('change', { password });
      else void run('login', { name: value('name'), password });
    }
    form.reset();
  }

  const title = codes ? copy.saveCodes : otp ? (otp.uri ? copy.scanTitle : copy.otpTitle) :
    view?.state === 'admin' ? copy.admin : view?.state === 'member' ? copy.account :
    changing ? copy.change : setup ? copy.setup : recover ? copy.rescue : copy.title;
  const username = <label>{copy.login}
    <input required name="name" dir="ltr" autoCapitalize="none" spellCheck={false}
      autoComplete={guest ? 'username' : 'off'} pattern="[a-zA-Z0-9._\-]{3,48}" maxLength={48} />
  </label>;

  if (hosting && (view?.state === 'admin' || view?.state === 'member')) {
    return <RoomPanel locale={locale} host={{ csrf: proof.current, back: () => { setHosting(false); void run('start'); } }} />;
  }
  if (chat && (view?.state === 'admin' || view?.state === 'member')) {
    return <TextChat locale={locale} target={chat} admin={view.state === 'admin'} csrf={proof.current}
      close={() => { setChat(''); void run('start'); }} />;
  }
  return <main className={styles.main} id="main" data-signed-in={view && !guest ? '' : undefined}>
    <section className={styles.panel} aria-busy={busy}>
      <div className={styles.top}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {view && !guest && <button className={styles.link} disabled={busy} onClick={() => run('logout')}>{copy.logout}</button>}
      </div>
      {codes && <>
        <p>{copy.saveHelp}</p>
        <ol dir="ltr" className={styles.codes}>{codes.map(code => <li key={code}><code>{code}</code></li>)}</ol>
        <button type="button" className="button button-solid" onClick={() => setCodes(undefined)}>{copy.saved}</button>
      </>}
      {otp && <>
        {otp.uri && <>
          <p>{copy.scan}</p>
          <div className={styles.qr}>
            <QRCodeSVG value={otp.uri} size={212} marginSize={4} level="M" title={copy.scanTitle} />
          </div>
          <details className={styles.manual}>
            <summary>{copy.manual}</summary>
            <code dir="ltr">{otp.seed}</code><small>{copy.privateKey}</small>
          </details>
        </>}
        {otp.target && <strong><bdi>{otp.target}</bdi></strong>}
        <p>{copy.otpHelp}</p>
        <form method="post" onSubmit={submit}>
          <label>{copy.otp}
            <input required autoFocus dir="ltr" name="otp" type="text" inputMode="numeric" pattern="[0-9]{6}"
              maxLength={6} autoComplete="one-time-code" placeholder="000000" />
          </label>
          <button type="submit" className="button button-solid" disabled={busy}>{copy.verify}</button>
        </form>
        <button type="button" disabled={busy} className={styles.link}
          onClick={() => { setOtp(undefined); setError(otp.uri ? (recover ? copy.recoveryError : copy.setupFailed) : ''); }}>{copy.cancel}</button>
      </>}
      {!otp && !codes && (guest || changing) && <>
        <p>{setup ? copy.owner : recover ? copy.restore : changing ? copy.deadline : copy.subtitle}</p>
        <form key={configuring ? title : view.state} method="post" onSubmit={submit}>
          {configuring && <fieldset className={styles.methods}>
            <legend>{copy.method}</legend>
            {(['totp', 'passkey'] as const).map(choice => (
              <label key={choice}>
                <input type="radio" name="method" value={choice} checked={method === choice}
                  onChange={() => setMethod(choice)} disabled={busy} />
                <span>{choice === 'totp' ? copy.app : copy.passkey}
                  <small>{choice === 'totp' ? copy.appHelp : copy.keyHelp}</small>
                </span>
              </label>
            ))}
          </fieldset>}
          {setup ? <label>{copy.code}<input name="code" type="password" dir="ltr" autoComplete="off"
            required pattern="[0-9a-f]{64}" maxLength={64} /></label> : recover ?
            <label>{copy.recovery}<input required name="recovery" dir="ltr" type="password" autoComplete="off" maxLength={40} /></label>
            : !changing && username}
          <label>{setup || changing ? copy.newPassword : copy.password}
            <input name="password" type="password" required minLength={setup || changing ? 15 : 1}
              maxLength={256} autoComplete={setup || changing ? 'new-password' : 'current-password'} />
          </label>
          {(setup || changing) && <>
            <small>{copy.minimum}</small>
            <label>{copy.confirmPassword}<input name="confirm" type="password" required maxLength={256} autoComplete="new-password" /></label>
          </>}
          <button type="submit" className="button button-solid" disabled={busy}>{title}</button>
        </form>
        {guest && <button type="button" disabled={busy} className={styles.link} onClick={() => {
          history.replaceState(history.state, '', location.pathname + (configuring ? '' : '#recover'));
          setSetup(false); setRecover(!configuring); setError(''); setNotice('');
        }}>{configuring ? copy.back : copy.lost}</button>}
      </>}
      {!otp && !codes && (view?.state === 'admin' || view?.state === 'member') && <button
        className="button button-outline" disabled={busy || !!confirm}
        onClick={() => { setSecret(undefined); setHosting(true); }}>{copy.hostRoom}</button>}
      {view?.state === 'member' && <>
        <p>{copy.signedIn} <bdi>{view.login}</bdi></p>
        <button className="button button-solid" disabled={busy} onClick={() => setChat('admin')}>{copy.openChat}</button>
      </>}
      {!otp && view?.state === 'admin' && <>
        <form method="post" onSubmit={submit}>
          {username}<small>{copy.hint}</small>
          <button className="button button-solid" type="submit" disabled={busy || !!confirm}>{copy.add}</button>
        </form>
        {secret && <div className={styles.notice} role="status">
          <label>{copy.temporary} · <bdi>{secret.login}</bdi>
            <input dir="ltr" readOnly autoComplete="off" value={secret.value} onFocus={e => e.currentTarget.select()} />
          </label>
          <p>{copy.once}</p><button className={styles.link} onClick={() => setSecret(undefined)}>{copy.hide}</button>
        </div>}
        <div className={styles.top}>
          <h2>{copy.users}</h2>
          <button disabled={busy || !!confirm} className={styles.link} onClick={() => run('list')}>{copy.refresh}</button>
        </div>
        {!view.accounts.length && <p>{copy.empty}</p>}
        <ul>{view.accounts.map(({ login, enabled }) => <li key={login}>
          <div className={styles.top}><bdi>{login}</bdi><small>{enabled ? copy.enabled : copy.disabled}</small></div>
          {enabled && !confirm && <button className="button button-outline" disabled={busy}
            onClick={() => { setSecret(undefined); setChat(login); }}>{copy.openChat}</button>}
          {confirm?.target === login ? <div className={styles.notice}>
            <strong>{copy[confirm.op]} · <bdi>{login}</bdi></strong>
            <p>{copy.warning}</p>
            <button disabled={busy} className={styles.link} onClick={() => run(confirm.op, { target: login })}>{copy.proceed}</button>
            <button disabled={busy} className={styles.link} onClick={() => setConfirm(undefined)}>{copy.cancel}</button>
          </div> : (enabled ? ['disable', 'reset'] as const : ['enable'] as const).map(op =>
            <button key={op} className={styles.link} disabled={busy || !!confirm}
              onClick={() => { setSecret(undefined); setConfirm({ op, target: login }); }}>{copy[op]}</button>)}
        </li>)}</ul>
      </>}
      {(notice || busy) && <p role="status">{busy ? copy.busy : notice}</p>}
      {error && <p role="alert">{error}</p>}
      {!view && !busy && <button className="button button-outline" onClick={() => window.location.reload()}>{copy.retry}</button>}
      <p className={styles.note}>{copy.note}</p>
    </section>
  </main>;
}
