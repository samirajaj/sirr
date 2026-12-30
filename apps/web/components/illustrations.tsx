import type { Dictionary } from '@sirr/i18n';

export function AndroidMark() {
  return <svg className="android-mark" viewBox="0 0 28 22" aria-hidden="true">
    <path d="m5.4 2.4 3.1 5.1M22.6 2.4l-3.1 5.1" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
    <path fillRule="evenodd" d="M1 19a13 13 0 0 1 26 0H1Zm6.8-7.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6Zm12.4 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6Z" />
  </svg>;
}

export function Arrow() {
  return <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 12h16m-6-6 6 6-6 6" />
  </svg>;
}

export function RoomExample({ copy }: { copy: Dictionary['example'] }) {
  return <figure className="scene" aria-label={copy.caption}>
    <div className="backdrop" aria-hidden="true" />
    <div className="handset" aria-hidden="true">
      <div className="screen">
        <div className="phone-bar" dir="ltr">
          <span>4:42</span><i />
          <svg viewBox="0 0 52 12">
            <path d="M0 8h2v3H0zm4-2h2v5H4zm4-2h2v7H8zm4-2h2v9h-2zM17 4q7-6 14 0l-2 2q-5-4-10 0zm3 3q4-4 8 0l-2 2q-2-2-4 0zm2.5 2.5q1.5-1.5 3 0L24 11Z" />
            <rect x="34" y="2" width="15" height="9" rx="2" fill="none" stroke="currentColor" />
            <rect x="35.5" y="3.5" width="12" height="6" rx="1" /><path d="M51 5v3" stroke="currentColor" />
          </svg>
        </div>
        <div className="room-head">
          <span className="room-symbol" />
          <div><b>{copy.room}</b><small>{copy.people}</small></div>
          <div className="portraits">{copy.messages.map(message => <i key={message.from}>{message.from[0]}</i>)}</div>
        </div>
        <div className="messages">
          <div className="expiry">{copy.expires}</div>
          {copy.messages.map(({ from, text }, index) => <div key={from} className={'message message-' + index}>
            {index !== 1 && <b>{from}</b>}{text}
            <small dir="ltr">4:4{index}{index === 1 && <svg viewBox="0 0 20 10"><path d="m1 4 4 4 7-7m-3 6 1 1 8-7" /></svg>}</small>
          </div>)}
        </div>
        <div className="writing"><i /><i /><i /></div>
        <div className="home-bar" />
      </div>
    </div>
    <div className="timer" aria-hidden="true">
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="15" opacity=".18" />
        <path d="M18 3A15 15 0 1 1 3 18M18 10v8l5 3" />
      </svg>
      {copy.remaining}
    </div>
  </figure>;
}

export function ConversationArt({ group }: { group: boolean }) {
  return <svg className="conversation-art" viewBox="0 0 136 100" aria-hidden="true">
    {group ? <>
      <path className="pale" d="M12 16h64a18 18 0 0 1 18 18v12a18 18 0 0 1-18 18H40L18 80V63A18 18 0 0 1 3 45V30a14 14 0 0 1 9-14Z" />
      <path className="ink" d="M21 35h46M21 46h31" />
      <circle className="blue" cx="94" cy="58" r="34" />
      <path className="white" d="M94 36a22 22 0 1 1-22 22M94 45v13l10 6" />
      <path className="white" strokeDasharray="1 6" d="M72 58a22 22 0 0 1 22-22" />
    </> : <>
      <path className="pale" d="M31 11h48a22 22 0 0 1 22 22v8a22 22 0 0 1-22 22H37L15 77V56Q7 50 7 40v-6a23 23 0 0 1 24-23Z" />
      <path className="ink" d="M27 30h46M27 42h18" />
      <path className="blue" d="M71 37h36q23 0 23 22 0 11-9 18v17l-20-12H71a22.5 22.5 0 0 1 0-45Z" />
      <path className="white" strokeDasharray=".1 13" strokeWidth="7" d="M76 60h27" />
    </>}
  </svg>;
}
