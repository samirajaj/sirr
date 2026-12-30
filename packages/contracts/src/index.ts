export type DatabaseState = 'ready' | 'unavailable' | 'unconfigured';
export interface ReadinessResponse {
  service: 'sirr-api';
  database: DatabaseState;
}

export function isReadinessResponse(value: unknown): value is ReadinessResponse {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<ReadinessResponse>;
  return data.service === 'sirr-api' &&
    (data.database === 'ready' || data.database === 'unconfigured' || data.database === 'unavailable');
}

export interface HealthResponse {
  status: 'ok';
  service: 'sirr-api';
  stage: 'foundation';
  capabilities: { messaging: false; endToEndEncryption: false };
}

export interface PublicRuntimeConfig {
  appName: 'Sirr';
  apiBaseUrl: string;
  stage: 'foundation';
}

export function createHealthResponse(): HealthResponse {
  return {
    status: 'ok', service: 'sirr-api', stage: 'foundation',
    capabilities: { messaging: false, endToEndEncryption: false },
  };
}

export function isHealthResponse(value: unknown): value is HealthResponse {
  if (typeof value !== 'object' || value === null) return false;
  const data = value as Partial<HealthResponse>;
  return data.status === 'ok' && data.service === 'sirr-api' && data.stage === 'foundation'
    && data.capabilities?.messaging === false && data.capabilities.endToEndEncryption === false;
}

export function createPublicRuntimeConfig(apiBaseUrl = 'http://localhost:3001'): PublicRuntimeConfig {
  // An empty base keeps /api/v1 requests on the origin that served the page.
  if (apiBaseUrl === 'same-origin') return { appName: 'Sirr', apiBaseUrl: '', stage: 'foundation' };
  const url = URL.parse(apiBaseUrl);
  const originOnly = /^https?:\/\/[^\s\\/@?#]+\/?$/i;
  if (!url || !originOnly.test(apiBaseUrl) ||
      (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    throw new Error('SIRR_PUBLIC_API_URL must be an HTTPS origin or a loopback HTTP origin');
  }
  return { appName: 'Sirr', apiBaseUrl: url.origin, stage: 'foundation' };
}
