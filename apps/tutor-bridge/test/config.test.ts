import { describe, expect, it, afterEach, vi } from 'vitest';
import { rmSync, statSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  loadConfig,
  readToken,
  tokenIsFresh,
  writeToken,
} from '../src/config.js';

const dirs: string[] = [];
function scratchDir(): string {
  const dir = path.join(
    tmpdir(),
    `ayc-config-${Math.random().toString(16).slice(2)}`,
  );
  dirs.push(dir);
  mkdirSync(dir, { recursive: true });
  return dir;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('bridge configuration', () => {
  it('binds loopback and never takes a host from the environment', () => {
    expect(loadConfig({ AYC_BRIDGE_HOST: '0.0.0.0' }).host).toBe('127.0.0.1');
  });

  it('defaults to the mock provider and treats anything unknown as mock', () => {
    expect(loadConfig({}).provider).toBe('mock');
    expect(loadConfig({ AYC_TUTOR_PROVIDER: 'nonsense' }).provider).toBe(
      'mock',
    );
    expect(loadConfig({ AYC_TUTOR_PROVIDER: 'siwc' }).provider).toBe('siwc');
  });

  it('has no shared secret and no client id when the environment is empty', () => {
    const config = loadConfig({});
    expect(config.sharedSecret).toBeNull();
    expect(config.clientId).toBeNull();
  });

  it('treats secrets shorter than 32 trimmed characters as unset and accepts 32', () => {
    const warning = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(
      loadConfig({ AYC_TUTOR_SECRET: ` ${'x'.repeat(31)} ` }).sharedSecret,
    ).toBeNull();
    expect(warning).toHaveBeenCalledTimes(1);
    expect(warning.mock.calls[0]?.join(' ')).not.toContain('x'.repeat(31));
    expect(loadConfig({ AYC_TUTOR_SECRET: 'x'.repeat(32) }).sharedSecret).toBe(
      'x'.repeat(32),
    );
    expect(loadConfig({ AYC_TUTOR_SECRET: '   ' }).sharedSecret).toBeNull();
    expect(warning).toHaveBeenCalledTimes(2);
    warning.mockRestore();
  });

  it('uses the documented ports', () => {
    const config = loadConfig({});
    expect(config.apiPort).toBe(8791);
    expect(config.loginPort).toBe(8792);
  });

  it('ignores a nonsense port rather than binding something surprising', () => {
    expect(loadConfig({ AYC_BRIDGE_API_PORT: 'not-a-port' }).apiPort).toBe(
      8791,
    );
    expect(loadConfig({ AYC_BRIDGE_API_PORT: '0' }).apiPort).toBe(8791);
    expect(loadConfig({ AYC_BRIDGE_API_PORT: '9000' }).apiPort).toBe(9000);
  });

  it('treats a blank token path as unset and configures the upstream timeout', () => {
    const fallback = loadConfig({ AYC_TUTOR_TOKEN_PATH: '   ' });
    expect(fallback.tokenPath).toBe(
      path.join(process.env.HOME!, '.config', 'ayc', 'tutor.json'),
    );
    expect(fallback.upstreamTimeoutMs).toBe(120_000);
    expect(
      loadConfig({ AYC_TUTOR_UPSTREAM_TIMEOUT_MS: '2500' }).upstreamTimeoutMs,
    ).toBe(2500);
  });
});

describe('token storage', () => {
  it('writes the token file 0600', () => {
    const target = path.join(scratchDir(), 'nested', 'tutor.json');
    writeToken(target, { accessToken: 'secret-value' });
    // Read the mode as octal: 0600 is exactly owner read/write.
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(statSync(path.dirname(target)).mode & 0o777).toBe(0o700);
  });

  it('tightens permissions on a file that already exists too loosely', () => {
    const target = path.join(scratchDir(), 'tutor.json');
    writeFileSync(target, '{}', { mode: 0o666 });
    chmodSync(target, 0o666);
    writeToken(target, { accessToken: 'secret-value' });
    expect(statSync(target).mode & 0o777).toBe(0o600);
  });

  it('tightens an existing parent directory before writing', () => {
    const directory = scratchDir();
    chmodSync(directory, 0o777);
    writeToken(path.join(directory, 'tutor.json'), {
      accessToken: 'secret-value',
    });
    expect(statSync(directory).mode & 0o777).toBe(0o700);
  });

  it('round-trips a token and reads back null when there is none', () => {
    const target = path.join(scratchDir(), 'tutor.json');
    expect(readToken(target)).toBeNull();
    writeToken(target, {
      accessToken: 'abc',
      refreshToken: 'def',
      expiresAt: 123,
      agentHostId: 'host',
    });
    expect(readToken(target)).toEqual({
      accessToken: 'abc',
      refreshToken: 'def',
      expiresAt: 123,
      agentHostId: 'host',
    });
  });

  it('treats a corrupt token file as no token rather than crashing', () => {
    const target = path.join(scratchDir(), 'tutor.json');
    writeFileSync(target, 'not json at all');
    expect(readToken(target)).toBeNull();
    writeFileSync(target, JSON.stringify({ refreshToken: 'only-refresh' }));
    expect(readToken(target)).toBeNull();
  });
});

describe('token freshness', () => {
  const now = 1_000_000;
  it('treats a missing token as stale', () => {
    expect(tokenIsFresh(null)).toBe(false);
  });

  it('treats a token without an expiry as fresh', () => {
    expect(tokenIsFresh({ accessToken: 'a' })).toBe(true);
  });

  it('refuses a token inside the refresh window', () => {
    expect(
      tokenIsFresh({ accessToken: 'a', expiresAt: now + 30_000 }, 60_000, now),
    ).toBe(false);
    expect(
      tokenIsFresh({ accessToken: 'a', expiresAt: now + 300_000 }, 60_000, now),
    ).toBe(true);
  });
});
