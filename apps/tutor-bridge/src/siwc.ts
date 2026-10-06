import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readToken, writeToken, type StoredToken } from './config.js';

/**
 * Sign in with ChatGPT. OAuth 2.0 with PKCE, and the redirect must be an HTTP
 * loopback on 127.0.0.1, which is why this cannot move into a hosted web process.
 *
 * Everything here is deliberately conservative: the verifier is never written to
 * disk, and nothing logged by this module contains a token.
 */

export const AUTHORIZE_URL = 'https://auth.openai.com/oauth/authorize';
export const TOKEN_URL = 'https://auth.openai.com/oauth/token';

export const SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'resource.invoke',
  'chatgpt.tokens.use.direct',
].join(' ');

export type Pkce = { verifier: string; challenge: string; state: string };

export function createPkce(): Pkce {
  const verifier = randomBytes(32).toString('base64url');
  return {
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    state: randomBytes(16).toString('base64url'),
  };
}

export function authorizeUrl(
  clientId: string,
  redirectUri: string,
  pkce: Pkce,
): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('code_challenge', pkce.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', pkce.state);
  url.searchParams.set('id_token_add_organizations', 'true');
  return url.toString();
}

/** Constant-time compare, so a wrong state cannot be probed a character at a time. */
export function stateMatches(
  expected: string,
  received: string | null,
): boolean {
  if (received === null) return false;
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(received).digest();
  return timingSafeEqual(a, b);
}

export function redirectUri(loginPort: number): string {
  return `http://127.0.0.1:${loginPort}/auth/callback`;
}

export type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
};
const tokenResponseSchema = {
  parse(value: unknown): TokenResponse {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new TypeError('Invalid OAuth token response');
    const response = value as Record<string, unknown>;
    for (const field of ['access_token', 'refresh_token', 'id_token']) {
      if (response[field] !== undefined && typeof response[field] !== 'string')
        throw new TypeError('Invalid OAuth token response');
    }
    if (
      response.expires_in !== undefined &&
      typeof response.expires_in !== 'number'
    ) {
      throw new TypeError('Invalid OAuth token response');
    }
    const accessToken = response.access_token;
    const refreshToken = response.refresh_token;
    const expiresIn = response.expires_in;
    const idToken = response.id_token;
    return {
      access_token: typeof accessToken === 'string' ? accessToken : undefined,
      refresh_token:
        typeof refreshToken === 'string' ? refreshToken : undefined,
      expires_in: typeof expiresIn === 'number' ? expiresIn : undefined,
      id_token: typeof idToken === 'string' ? idToken : undefined,
    };
  },
};

export function toStoredToken(response: TokenResponse): StoredToken {
  if (!response.access_token)
    throw new Error('Token response had no access_token');
  const stored: StoredToken = { accessToken: response.access_token };
  if (response.refresh_token) stored.refreshToken = response.refresh_token;
  if (typeof response.expires_in === 'number')
    stored.expiresAt = Date.now() + response.expires_in * 1000;
  return stored;
}

async function postToken(
  body: URLSearchParams,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenResponse> {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok)
    throw new Error(`Token endpoint refused the exchange: ${response.status}`);
  return tokenResponseSchema.parse(await response.json());
}

export async function exchangeCode(input: {
  clientId: string;
  code: string;
  verifier: string;
  loginPort: number;
  fetchImpl?: typeof fetch;
}): Promise<StoredToken> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: input.clientId,
    code: input.code,
    redirect_uri: redirectUri(input.loginPort),
    code_verifier: input.verifier,
  });
  return toStoredToken(await postToken(body, input.fetchImpl));
}

/**
 * Refresh, keeping the previous refresh token if the response omits a new one.
 * Some providers rotate on every refresh and some do not, so replacing blindly can
 * strand a session that was working.
 */
export async function refresh(input: {
  clientId: string;
  current: StoredToken;
  fetchImpl?: typeof fetch;
}): Promise<StoredToken> {
  if (!input.current.refreshToken) throw new Error('No refresh token stored');
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: input.clientId,
    refresh_token: input.current.refreshToken,
  });
  const response = await postToken(body, input.fetchImpl);
  const next = toStoredToken(response);
  return {
    ...next,
    refreshToken: next.refreshToken ?? input.current.refreshToken,
  };
}

/** Refresh only when the token is missing or close to expiry. */
let refreshInFlight: Promise<StoredToken> | null = null;

async function refreshOnce(input: {
  clientId: string;
  tokenPath: string;
  current: StoredToken;
  fetchImpl?: typeof fetch;
}): Promise<StoredToken> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = refresh({
    clientId: input.clientId,
    current: input.current,
    fetchImpl: input.fetchImpl,
  })
    .then((next) => {
      writeToken(input.tokenPath, next);
      return next;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/** Refresh after an upstream 401, unless another request already replaced the token. */
export async function refreshTokenAfterUnauthorized(input: {
  clientId: string;
  tokenPath: string;
  usedAccessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<StoredToken | null> {
  const current = readToken(input.tokenPath);
  if (!current) return null;
  if (current.accessToken !== input.usedAccessToken) return current;
  return refreshOnce({ ...input, current });
}

export async function ensureFreshToken(input: {
  clientId: string;
  tokenPath: string;
  now?: number;
  fetchImpl?: typeof fetch;
}): Promise<StoredToken | null> {
  const current = readToken(input.tokenPath);
  if (!current) return null;
  const skew = 120_000;
  if (
    current.expiresAt !== undefined &&
    current.expiresAt - skew > (input.now ?? Date.now())
  )
    return current;
  // Another caller may have completed a refresh after our initial read.
  if (refreshInFlight) return refreshInFlight;
  const latest = readToken(input.tokenPath);
  if (latest && latest.accessToken !== current.accessToken) return latest;
  return refreshOnce({ ...input, current });
}
