// Read on the server in both services. Never derive the relying party from a request.
export function accountOrigin(env: Readonly<Record<string, string | undefined>>): string | undefined {
  if (env.VERCEL === '1') {
    if (env.VERCEL_ENV !== 'production' || env.VERCEL_GIT_COMMIT_REF !== 'main' ||
        env.VERCEL_GIT_REPO_OWNER !== 'samirajaj' || env.VERCEL_GIT_REPO_SLUG !== 'sirr') return;
    if (env.VERCEL_PROJECT_PRODUCTION_URL && env.VERCEL_PROJECT_PRODUCTION_URL !== 'sirr-website.vercel.app') return;
    if (env.VERCEL_PROJECT_PRODUCTION_URL || env.SIRR_PUBLIC_SITE_URL === 'https://sirr-website.vercel.app') {
      return 'https://sirr-website.vercel.app';
    }
    return;
  }
  const url = URL.parse(env.SIRR_ACCOUNTS_ORIGIN ?? '');
  if (url?.protocol === 'https:' && url.href === url.origin + '/' && !url.username && !url.password) return url.origin;
}

export type AccountSummary = { login: string; enabled: boolean };
export interface TextDevice { id: string; peer: string; key: string }
export interface TextRecord {
  sequence: string; command: string; sender: string; ciphertext: string; at: string; attachment: string | null;
}
export interface TextPage extends TextDevice { state: 'ready'; messages: TextRecord[]; more: boolean }
export type AccountView =
  | { state: 'guest' }
  | { state: 'change' | 'member'; login: string }
  | { state: 'admin'; accounts: AccountSummary[]; temporary?: string };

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
  capabilities: { messaging: boolean; endToEndEncryption: false };
}

export interface PublicRuntimeConfig {
  appName: 'Sirr';
  apiBaseUrl: string;
  stage: 'foundation';
}

export function createHealthResponse(messaging = false): HealthResponse {
  return {
    status: 'ok', service: 'sirr-api', stage: 'foundation',
    capabilities: { messaging, endToEndEncryption: false },
  };
}

export function isHealthResponse(value: unknown): value is HealthResponse {
  if (typeof value !== 'object' || value === null) return false;
  const data = value as Partial<HealthResponse>;
  return data.status === 'ok' && data.service === 'sirr-api' && data.stage === 'foundation'
    && typeof data.capabilities?.messaging === 'boolean' && data.capabilities.endToEndEncryption === false;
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
