'use client';

import { useEffect, useState } from 'react';

export function ThemeToggle({ label }: { label: string }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    let preference: string | null = null;
    try { preference = localStorage.getItem('sirr.theme'); } catch { /* Theme storage is optional. */ }
    const next = preference ? preference === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(next);
    document.documentElement.dataset['theme'] = next ? 'dark' : 'light';
  }, []);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset['theme'] = next ? 'dark' : 'light';
    try { localStorage.setItem('sirr.theme', next ? 'dark' : 'light'); } catch { /* A blocked preference store must not break navigation. */ }
  }
  return <button className="theme-toggle" aria-label={label} aria-pressed={dark} onClick={toggle}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></> :
        <path d="M20.1 15.7A8.5 8.5 0 0 1 8.3 3.9 8.5 8.5 0 1 0 20.1 15.7Z" />}
    </svg>
  </button>;
}
