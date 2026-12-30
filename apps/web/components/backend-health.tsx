'use client';

import { useState } from 'react';
import { isHealthResponse, isReadinessResponse, type DatabaseState, type PublicRuntimeConfig } from '@sirr/contracts';
import type { Dictionary } from '@sirr/i18n';

export function BackendHealth({ copy }: { copy: Dictionary['health'] }) {
  const [state, setState] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');
  const [database, setDatabase] = useState<DatabaseState | 'unknown'>();
  async function check() {
    setState('checking');
    setDatabase(undefined);
    let api: string;
    try {
      const configResponse = await fetch('/api/runtime', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!configResponse.ok) throw new Error('Runtime configuration unavailable');
      const config: PublicRuntimeConfig = await configResponse.json();
      api = config.apiBaseUrl;
      const response = await fetch(`${api}/api/v1/health`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok || !isHealthResponse(await response.json())) throw Error();
    } catch { setState('offline'); return; }
    try {
      const response = await fetch(`${api}/api/v1/ready`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      const body: unknown = await response.json();
      if (!isReadinessResponse(body) || response.status !== (body.database === 'ready' ? 200 : 503)) throw Error();
      setDatabase(body.database);
    } catch { setDatabase('unknown'); }
    setState('online');
  }
  return <section className="health-panel" aria-labelledby="health-title">
    <div><span className="eyebrow">API</span><h3 id="health-title">{copy.title}</h3><p>{copy.text}</p></div>
    <div className="health-controls">
      <div role="status" aria-live="polite">
        <span className={`health-state ${state}`}><span className="health-dot" aria-hidden="true" />{copy[state]}</span>
        {database && <span className={`health-state ${database}`}><span className="health-dot" aria-hidden="true" />{copy[database]}</span>}
      </div>
      <button className="button button-outline" onClick={check} disabled={state === 'checking'}>{copy.button}</button>
    </div>
    <p className="health-caution">{copy.caution}</p>
  </section>;
}
