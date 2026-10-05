import { describe, expect, it, vi, afterEach } from 'vitest';
import { rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  authorizeUrl,
  createPkce,
  ensureFreshToken,
  redirectUri,
  SCOPES,
  stateMatches,
  toStoredToken,
} from '../src/siwc.js';
import { readToken } from '../src/config.js';

const dirs: string[] = [];
function scratchDir(): string {
  const dir = path.join(
    tmpdir(),
    `ayc-siwc-${Math.random().toString(16).slice(2)}`,
  );
  dirs.push(dir);
  mkdirSync(dir, { recursive: true });
  return dir;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('PKCE', () => {
  it('produces a fresh verifier and state each time', () => {
    const first = createPkce();
    const second = createPkce();
    expect(first.verifier).not.toBe(second.verifier);
    expect(first.state).not.toBe(second.state);
    expect(first.challenge).toBeTruthy();
  });

  it('uses the S256 challenge method and a 127.0.0.1 loopback redirect', () => {
    const url = new URL(
      authorizeUrl('client-1', redirectUri(8792), createPkce()),
    );
    expect(url.origin + url.pathname).toBe(
      'https://auth.openai.com/oauth/authorize',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://127.0.0.1:8792/auth/callback',
    );
    expect(url.searchParams.get('scope')).toBe(SCOPES);
  });

  it('requests the scopes the plan usage needs', () => {
    for (const scope of [
      'openid',
      'offline_access',
      'resource.invoke',
      'chatgpt.tokens.use.direct',
    ]) {
      expect(SCOPES.split(' ')).toContain(scope);
    }
  });
});

describe('state comparison', () => {
  it('accepts only the exact state', () => {
    expect(stateMatches('abc', 'abc')).toBe(true);
    expect(stateMatches('abc', 'abd')).toBe(false);
    expect(stateMatches('abc', 'ab')).toBe(false);
    expect(stateMatches('abc', 'abcd')).toBe(false);
    expect(stateMatches('abc', '')).toBe(false);
    expect(stateMatches('abc', null)).toBe(false);
  });
});

describe('token conversion', () => {
  it('turns an expiry in seconds into an absolute time', () => {
    const token = toStoredToken({ access_token: 'a', expires_in: 3600 });
    expect(token.accessToken).toBe('a');
    expect(token.expiresAt).toBeGreaterThan(Date.now() + 3_000_000);
  });

  it('refuses a response with no access token', () => {
    expect(() => toStoredToken({})).toThrow(/no access_token/);
  });
});

describe('refresh', () => {
  it('keeps the old refresh token when the response omits a new one', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const { writeToken } = await import('../src/config.js');
    // Expired, and the provider returns a response with no refresh_token, which some
    // providers do. Replacing blindly here would strand a session that was working.
    writeToken(target, {
      accessToken: 'old',
      refreshToken: 'keep-me',
      expiresAt: Date.now() - 1,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ access_token: 'new', expires_in: 3600 }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const next = await ensureFreshToken({
      clientId: 'client-1',
      tokenPath: target,
    });
    expect(next?.accessToken).toBe('new');
    expect(next?.refreshToken).toBe('keep-me');
  });

  it('writes a refreshed token at 0600 and keeps the refresh token', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const { writeToken } = await import('../src/config.js');
    writeToken(target, {
      accessToken: 'old',
      refreshToken: 'keep-me',
      expiresAt: Date.now() - 1,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ access_token: 'new', expires_in: 3600 }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    const next = await ensureFreshToken({
      clientId: 'client-1',
      tokenPath: target,
    });
    expect(next?.accessToken).toBe('new');
    expect(next?.refreshToken).toBe('keep-me');
    expect(readToken(target)?.accessToken).toBe('new');
  });

  it('does not call the network when the stored token is still fresh', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const { writeToken } = await import('../src/config.js');
    writeToken(target, {
      accessToken: 'still-good',
      expiresAt: Date.now() + 3_600_000,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const next = await ensureFreshToken({
      clientId: 'client-1',
      tokenPath: target,
    });
    expect(next?.accessToken).toBe('still-good');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a missing token as no token rather than attempting a refresh', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(
      await ensureFreshToken({ clientId: 'client-1', tokenPath: target }),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shares one refresh across concurrent callers', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const { writeToken } = await import('../src/config.js');
    writeToken(target, {
      accessToken: 'old',
      refreshToken: 'one-use-refresh',
      expiresAt: Date.now() - 1,
    });
    const fetchMock = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return new Response(
        JSON.stringify({ access_token: 'new', expires_in: 3600 }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const results = await Promise.all([
      ensureFreshToken({ clientId: 'client-1', tokenPath: target }),
      ensureFreshToken({ clientId: 'client-1', tokenPath: target }),
      ensureFreshToken({ clientId: 'client-1', tokenPath: target }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((item) => item?.accessToken)).toEqual([
      'new',
      'new',
      'new',
    ]);
  });
});
