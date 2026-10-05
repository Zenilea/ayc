import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequestFailure, isAllowedHostHeader } from './request-guard';

afterEach(() => vi.unstubAllEnvs());

describe('request host guard', () => {
  it.each(['localhost', 'localhost:8795', '127.0.0.1', '127.0.0.1:8790', '[::1]:8790', 'mini.tail1234.ts.net:8443'])('allows %s', (host) => {
    expect(isAllowedHostHeader(host)).toBe(true);
  });

  it('allows the configured public URL hostname', () => {
    expect(isAllowedHostHeader('AYC.example:8443', 'https://ayc.example/path')).toBe(true);
  });

  it.each(['evil.example', '127.0.0.1.evil.example', 'ts.net.evil.example', ''])('rejects %s', (host) => {
    expect(isAllowedHostHeader(host)).toBe(false);
  });

  it('rejects a missing Host header', () => expect(isAllowedHostHeader(null)).toBe(false));
});

describe('API CSRF guard', () => {
  const failure = (headers: Record<string, string>, method = 'POST', path = '/api/attempts') => apiRequestFailure(method, path, new Headers(headers));

  it.each(['same-site', 'cross-site'])('rejects Sec-Fetch-Site: %s', (site) => {
    expect(failure({ 'sec-fetch-site': site, 'content-type': 'application/json' })).toBe(403);
  });
  it.each(['none', 'same-origin'])('allows Sec-Fetch-Site: %s', (site) => {
    expect(failure({ 'sec-fetch-site': site, 'content-type': 'application/json' })).toBeNull();
  });
  it('allows absent Sec-Fetch-Site when the media type is JSON', () => {
    expect(failure({ 'content-type': 'application/json' })).toBeNull();
  });
  it('requires application/json and accepts parameters case-insensitively', () => {
    expect(failure({ 'content-type': 'text/plain' })).toBe(415);
    expect(failure({ 'content-type': 'application/json; charset=utf-8' })).toBeNull();
    expect(failure({})).toBe(415);
  });
  it.each([
    ['null', 403],
    ['https://evil.example', 403],
    ['https://mini.tail1234.ts.net:8443', null],
  ] as const)('checks Origin %s', (origin, expected) => {
    expect(failure({ origin, 'content-type': 'application/json' })).toBe(expected);
  });
  it('does not apply API CSRF checks to safe methods or non-API paths', () => {
    expect(failure({}, 'GET')).toBeNull();
    expect(failure({}, 'POST', '/home')).toBeNull();
  });
});
