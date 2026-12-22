// HTTP calls to Daikin's Onecta cloud: the OAuth sign-in and the device API.
// Docs: https://developer.cloud.daikineurope.com (Onecta API, "General API guidelines").
// DAIKIN_IDP_URL and DAIKIN_API_URL exist only to point tests or a local mock elsewhere.

const idpUrl = () => (process.env.DAIKIN_IDP_URL || 'https://idp.onecta.daikineurope.com').replace(/\/+$/, '');
const apiUrl = () => (process.env.DAIKIN_API_URL || 'https://api.onecta.daikineurope.com').replace(/\/+$/, '');
const TIMEOUT_MS = 15_000;
export const DAIKIN_SCOPE = 'openid onecta:basic.integration';

export function daikinCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.DAIKIN_CLIENT_ID?.trim();
  const clientSecret = process.env.DAIKIN_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Daikin refused the login: only signing in again fixes it */
export class DaikinAuthError extends Error {}
/** 429: Daikin asks to wait retryAfterSeconds */
export class DaikinRateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`Rate limited for ${retryAfterSeconds} s`);
  }
}
export class DaikinApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export interface DaikinTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

export interface DaikinCallInfo {
  /** x-ratelimit-remaining-day, when Daikin sent it */
  remainingDay: number | null;
}

export function authorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: DAIKIN_SCOPE,
    state,
  });
  return `${idpUrl()}/v1/oidc/authorize?${params}`;
}

async function tokenRequest(form: Record<string, string>, previousRefresh?: string): Promise<DaikinTokens> {
  const creds = daikinCredentials();
  if (!creds) throw new DaikinApiError(0, 'DAIKIN_CLIENT_ID / DAIKIN_CLIENT_SECRET non impostati');
  const response = await fetch(`${idpUrl()}/v1/oidc/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ ...form, client_id: creds.clientId, client_secret: creds.clientSecret }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let body: { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string } = {};
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON
  }
  if (!response.ok || !body.access_token) {
    const reason = body.error_description || body.error || text.slice(0, 200) || `HTTP ${response.status}`;
    // 400/401 from the token endpoint = bad code, revoked or expired refresh token, wrong client
    if (response.status === 400 || response.status === 401) throw new DaikinAuthError(reason);
    throw new DaikinApiError(response.status, reason);
  }
  const refreshToken = body.refresh_token || previousRefresh;
  if (!refreshToken) throw new DaikinAuthError('Daikin non ha restituito un refresh token');
  return {
    accessToken: body.access_token,
    refreshToken,
    expiresAt: new Date(Date.now() + Math.max(60, body.expires_in ?? 3600) * 1000),
  };
}

export const exchangeCode = (code: string, redirectUri: string) =>
  tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });

/** Daikin may rotate the refresh token: always keep the one returned */
export const refreshTokens = (refreshToken: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken }, refreshToken);

/** Best effort: disconnecting must work even when Daikin does not answer */
export async function revokeToken(refreshToken: string): Promise<void> {
  const creds = daikinCredentials();
  if (!creds) return;
  try {
    await fetch(`${idpUrl()}/v1/oidc/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: refreshToken,
        token_type_hint: 'refresh_token',
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // ignored
  }
}

const intHeader = (response: Response, name: string) => {
  const value = response.headers.get(name);
  const parsed = value === null ? NaN : parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
};

/** One call to the device API; every call counts against the daily limit */
export async function daikinRequest<T>(
  accessToken: string,
  path: string,
  init?: { method: 'PATCH'; body: unknown }
): Promise<{ data: T | null; info: DaikinCallInfo }> {
  const response = await fetch(`${apiUrl()}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json',
      ...(init ? { 'content-type': 'application/json' } : {}),
    },
    body: init ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const info = { remainingDay: intHeader(response, 'x-ratelimit-remaining-day') };
  if (response.status === 429) {
    throw new DaikinRateLimitError(Math.min(86_400, intHeader(response, 'retry-after') ?? 3_600));
  }
  if (response.status === 401) throw new DaikinAuthError('Accesso a Daikin scaduto');
  const text = await response.text();
  if (!response.ok) throw new DaikinApiError(response.status, text.slice(0, 300) || `HTTP ${response.status}`);
  return { data: text ? (JSON.parse(text) as T) : null, info };
}
