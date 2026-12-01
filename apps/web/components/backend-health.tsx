'use client';

import { useState } from 'react';
import { isHealthResponse, type PublicRuntimeConfig } from '@sirr/contracts';
import type { Dictionary } from '@sirr/i18n';

export function BackendHealth({ copy }: { copy: Dictionary['health'] }) {
  const [state, setState] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');
  async function check() {
    setState('checking');
    try {
      const configResponse = await fetch('/api/runtime', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!configResponse.ok) throw new Error('Runtime configuration unavailable');
      const config: PublicRuntimeConfig = await configResponse.json();
      const response = await fetch(`${config.apiBaseUrl}/api/v1/health`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      setState(response.ok && isHealthResponse(await response.json()) ? 'online' : 'offline');
    } catch { setState('offline'); }
  }
  return <section className="health-panel" aria-labelledby="health-title">
    <div><span className="eyebrow">API</span><h3 id="health-title">{copy.title}</h3><p>{copy.text}</p></div>
    <div className="health-controls">
      <span className={`health-state ${state}`} role="status" aria-live="polite"><span className="health-dot" aria-hidden="true" />{copy[state]}</span>
      <button className="button button-outline" onClick={check} disabled={state === 'checking'}>{copy.button}</button>
    </div>
    <p className="health-caution">{copy.caution}</p>
  </section>;
}
