import { headers } from 'next/headers';

/** `locked` is the fail-closed mode: nothing is authorized, so a bad deploy config serves 403s, not open data. */
export type AuthMode = 'dev' | 'tailscale' | 'locked';

export function authMode(): AuthMode {
  const mode = process.env.AUTH_MODE;
  if (mode === 'tailscale') return 'tailscale';
  if (mode === 'dev')
    return process.env.NODE_ENV === 'production' ? 'locked' : 'dev';
  // Only an unset variable outside production falls back to dev, so `pnpm dev` works untouched.
  // A typo or a missing variable in production must not quietly open the app.
  if (mode === undefined && process.env.NODE_ENV !== 'production') return 'dev';
  return 'locked';
}

const DEV_USER_HEADER = 'x-ayc-dev-user';
const DEV_USER_PATTERN = /^[a-z0-9-]+@e2e\.test$/;

/**
 * The identity a set of request headers stands for. Pure, so middleware (which has no
 * `next/headers` context) and tests can use it. The dev-user header exists so e2e specs
 * can each own a user; it is ignored outside dev mode so it can never impersonate anyone.
 */
export function identityFromHeaders(requestHeaders: Headers): string {
  const mode = authMode();
  if (mode === 'dev') {
    const requested = requestHeaders.get(DEV_USER_HEADER);
    return requested && DEV_USER_PATTERN.test(requested)
      ? requested
      : 'dev@local';
  }
  if (mode === 'tailscale')
    return requestHeaders.get('Tailscale-User-Login') ?? '';
  return '';
}

/**
 * The caller's identity. It always reads request headers itself (from the given request, or
 * from `next/headers` in pages and server code), so there is no way to ask for it without them.
 */
export async function identity(request?: Request): Promise<string> {
  return identityFromHeaders(request ? request.headers : await headers());
}

export function assertLoopbackBind(host = process.env.HOSTNAME ?? '127.0.0.1') {
  if (authMode() === 'tailscale' && host !== '127.0.0.1')
    throw new Error('AUTH_MODE=tailscale requires binding to 127.0.0.1');
}

export function isAuthorized(request: Request): boolean {
  const mode = authMode();
  if (mode === 'dev') return true;
  if (mode === 'locked') return false;
  const owner = process.env.AYC_OWNER_EMAIL;
  return Boolean(owner) && identityFromHeaders(request.headers) === owner;
}
