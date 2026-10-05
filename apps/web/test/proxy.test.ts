import { describe, expect, it, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../src/proxy';
afterEach(() => {
  delete process.env.AUTH_MODE;
  delete process.env.AYC_OWNER_EMAIL;
});
describe('owner proxy', () => {
  it('requires the configured Tailscale identity', () => {
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'a@b.c';
    const denied = proxy(
      new NextRequest('http://127.0.0.1:8790/', {
        headers: { host: '127.0.0.1:8790' },
      }),
    );
    expect(denied.status).toBe(403);
    expect(
      proxy(
        new NextRequest('http://127.0.0.1:8790/curate', {
          headers: { host: '127.0.0.1:8790' },
        }),
      ).status,
    ).toBe(403);
    const allowed = proxy(
      new NextRequest('http://127.0.0.1:8790/', {
        headers: { host: '127.0.0.1:8790', 'Tailscale-User-Login': 'a@b.c' },
      }),
    );
    expect(allowed.status).toBe(200);
  });
});
