import { afterEach, describe, expect, it, vi } from 'vitest';
import { authMode, identityFromHeaders, isAuthorized } from './auth';

function env(authModeValue: string | undefined, nodeEnv: string) {
  vi.unstubAllEnvs();
  if (authModeValue === undefined) delete process.env.AUTH_MODE;
  else vi.stubEnv('AUTH_MODE', authModeValue);
  vi.stubEnv('NODE_ENV', nodeEnv);
}

const req = (headers: Record<string, string> = {}) =>
  new Request('http://localhost/', { headers });

afterEach(() => vi.unstubAllEnvs());

describe('authMode', () => {
  it.each([
    ['tailscale', 'production', 'tailscale'],
    ['tailscale', 'development', 'tailscale'],
    ['dev', 'production', 'locked'],
    ['dev', 'development', 'dev'],
    [undefined, 'development', 'dev'],
    [undefined, 'test', 'dev'],
    [undefined, 'production', 'locked'],
    ['tailscle', 'production', 'locked'],
    ['tailscle', 'development', 'locked'],
    ['', 'development', 'locked'],
    ['Tailscale', 'production', 'locked'],
  ])('AUTH_MODE=%s NODE_ENV=%s -> %s', (mode, nodeEnv, expected) => {
    env(mode, nodeEnv);
    expect(authMode()).toBe(expected);
  });
});

describe('identityFromHeaders', () => {
  it('honours a well-formed dev-user header in dev mode', () => {
    env('dev', 'development');
    expect(
      identityFromHeaders(
        req({ 'x-ayc-dev-user': 'review-1@e2e.test' }).headers,
      ),
    ).toBe('review-1@e2e.test');
  });

  it.each([
    'Review@e2e.test',
    'a@example.com',
    'a b@e2e.test',
    '@e2e.test',
    'a@e2e.test.evil.com',
    'a@e2e.testx',
  ])('ignores a malformed dev-user header %j', (value) => {
    env('dev', 'development');
    expect(identityFromHeaders(new Headers({ 'x-ayc-dev-user': value }))).toBe(
      'dev@local',
    );
  });

  it('falls back to dev@local without the header', () => {
    env('dev', 'development');
    expect(identityFromHeaders(req().headers)).toBe('dev@local');
  });

  it('ignores the dev-user header in tailscale and locked modes', () => {
    env('tailscale', 'production');
    expect(
      identityFromHeaders(req({ 'x-ayc-dev-user': 'a@e2e.test' }).headers),
    ).toBe('');
    env('nope', 'production');
    expect(
      identityFromHeaders(req({ 'x-ayc-dev-user': 'a@e2e.test' }).headers),
    ).toBe('');
  });

  it('reads the tailscale login from the header', () => {
    env('tailscale', 'production');
    expect(
      identityFromHeaders(
        req({ 'Tailscale-User-Login': 'owner@e2e.test' }).headers,
      ),
    ).toBe('owner@e2e.test');
    expect(identityFromHeaders(req().headers)).toBe('');
  });
});

describe('isAuthorized', () => {
  it('allows everything in dev and nothing when locked', () => {
    env('dev', 'development');
    expect(isAuthorized(req())).toBe(true);
    env('dev', 'production');
    expect(isAuthorized(req())).toBe(false);
    env(undefined, 'production');
    expect(
      isAuthorized(req({ 'Tailscale-User-Login': 'owner@e2e.test' })),
    ).toBe(false);
  });

  it('allows only the owner in tailscale mode', () => {
    env('tailscale', 'production');
    vi.stubEnv('AYC_OWNER_EMAIL', 'owner@e2e.test');
    expect(
      isAuthorized(req({ 'Tailscale-User-Login': 'owner@e2e.test' })),
    ).toBe(true);
    expect(
      isAuthorized(req({ 'Tailscale-User-Login': 'other@e2e.test' })),
    ).toBe(false);
    expect(isAuthorized(req())).toBe(false);
  });
});
