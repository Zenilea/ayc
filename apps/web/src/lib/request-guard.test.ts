import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequestFailure, isAllowedHostHeader } from './request-guard';

beforeEach(() =>
  vi.stubEnv('AYC_PUBLIC_URL', 'https://mini.tail1234.ts.net:8443'),
);
afterEach(() => vi.unstubAllEnvs());

describe('request host guard', () => {
  it.each([
    'localhost',
    'localhost:8795',
    '127.0.0.1',
    '127.0.0.1:8790',
    '[::1]:8790',
  ])('allows %s', (host) => {
    expect(isAllowedHostHeader(host)).toBe(true);
  });

  it('allows the configured public URL hostname', () => {
    expect(
      isAllowedHostHeader('AYC.example:8443', 'https://ayc.example/path'),
    ).toBe(true);
  });

  it('allows only the configured ts.net hostname', () => {
    expect(
      isAllowedHostHeader(
        'mini.tail1234.ts.net:8443',
        'https://mini.tail1234.ts.net:8443',
      ),
    ).toBe(true);
    expect(
      isAllowedHostHeader(
        'other.tail1234.ts.net',
        'https://mini.tail1234.ts.net:8443',
      ),
    ).toBe(false);
    expect(isAllowedHostHeader('mini.tail1234.ts.net', '')).toBe(false);
  });

  it.each([
    'evil.example',
    '127.0.0.1.evil.example',
    'ts.net.evil.example',
    '',
  ])('rejects %s', (host) => {
    expect(isAllowedHostHeader(host)).toBe(false);
  });

  it('rejects a missing Host header', () =>
    expect(isAllowedHostHeader(null)).toBe(false));
});

describe('API CSRF guard', () => {
  const failure = (
    headers: Record<string, string>,
    method = 'POST',
    path = '/api/attempts',
  ) => {
    const parsedHeaders = new Headers(headers);
    return apiRequestFailure(
      method,
      path,
      parsedHeaders,
      parsedHeaders.get('host'),
    );
  };

  it.each(['same-site', 'cross-site'])('rejects Sec-Fetch-Site: %s', (site) => {
    expect(
      failure({ 'sec-fetch-site': site, 'content-type': 'application/json' }),
    ).toBe(403);
  });
  it.each(['none', 'same-origin'])('allows Sec-Fetch-Site: %s', (site) => {
    expect(
      failure({ 'sec-fetch-site': site, 'content-type': 'application/json' }),
    ).toBeNull();
  });
  it('allows absent Sec-Fetch-Site when the media type is JSON', () => {
    expect(failure({ 'content-type': 'application/json' })).toBeNull();
  });
  it('requires application/json and accepts parameters case-insensitively', () => {
    expect(failure({ 'content-type': 'text/plain' })).toBe(415);
    expect(
      failure({ 'content-type': 'application/json; charset=utf-8' }),
    ).toBeNull();
    expect(failure({})).toBe(415);
  });
  it.each([
    ['null', 'mini.tail1234.ts.net:8443', 403],
    ['https://evil.example', 'evil.example', 403],
    ['https://mini.tail1234.ts.net:8443', 'mini.tail1234.ts.net:8443', null],
    ['https://mini.tail1234.ts.net', 'mini.tail1234.ts.net', null],
    ['https://mini.tail1234.ts.net:443', 'mini.tail1234.ts.net', null],
    ['https://mini.tail1234.ts.net', 'mini.tail1234.ts.net:443', null],
    ['http://localhost:80', 'localhost', null],
    ['http://localhost', 'localhost:80', null],
    ['https://localhost', 'localhost:80', 403],
    ['https://MINI.TAIL1234.TS.NET:8443', 'mini.tail1234.ts.net:8443', null],
    ['https://mini.tail1234.ts.net:443', 'mini.tail1234.ts.net:8443', 403],
    ['http://mini.tail1234.ts.net:8795', 'mini.tail1234.ts.net:8443', 403],
    ['https://mini.tail1234.ts.net:8443', '', 403],
  ] as const)('checks Origin %s against Host %s', (origin, host, expected) => {
    const headers = { origin, 'content-type': 'application/json' };
    expect(failure(host ? { ...headers, host } : headers)).toBe(expected);
  });
  it('does not apply API CSRF checks to safe methods or non-API paths', () => {
    expect(failure({}, 'GET')).toBeNull();
    expect(failure({}, 'POST', '/home')).toBeNull();
  });
});
