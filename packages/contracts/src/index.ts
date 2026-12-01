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
  const url = new URL(apiBaseUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('SIRR_PUBLIC_API_URL must be an HTTP(S) origin without credentials, path, query or fragment');
  }
  return { appName: 'Sirr', apiBaseUrl: url.origin, stage: 'foundation' };
}
