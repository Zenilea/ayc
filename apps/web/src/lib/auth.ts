import type { NextRequest } from 'next/server';
export type AuthMode = 'dev' | 'tailscale';
export function authMode(): AuthMode { return process.env.AUTH_MODE === 'tailscale' ? 'tailscale' : 'dev'; }
export function identity(request?: NextRequest): string {
  if (authMode() === 'dev') return 'dev@local';
  return request?.headers.get('Tailscale-User-Login') ?? '';
}
export function assertLoopbackBind(host = process.env.HOSTNAME ?? '127.0.0.1') {
  if (authMode() === 'tailscale' && host !== '127.0.0.1') throw new Error('AUTH_MODE=tailscale requires binding to 127.0.0.1');
}
export function isAuthorized(request: NextRequest): boolean {
  return authMode() === 'dev' || (Boolean(process.env.AYC_OWNER_EMAIL) && identity(request) === process.env.AYC_OWNER_EMAIL);
}
