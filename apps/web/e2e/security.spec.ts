import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'security@e2e.test',
    'Tailscale-User-Login': 'owner@e2e.test',
  },
});

test('security response headers and JSON API guards', async ({
  page,
  request,
}) => {
  const pageResponse = await gotoReady(page, '/');
  expect(pageResponse?.headers()['x-frame-options']).toBe('DENY');

  const textResponse = await request.post('/api/attempts', {
    headers: { 'content-type': 'text/plain' },
    data: '{}',
  });
  expect(textResponse.status()).toBe(415);

  const crossSiteResponse = await request.post('/api/attempts', {
    headers: {
      'content-type': 'application/json',
      'sec-fetch-site': 'cross-site',
    },
    data: '{}',
  });
  expect(crossSiteResponse.status()).toBe(403);

  const evilOriginResponse = await request.post('/api/attempts', {
    headers: {
      'content-type': 'application/json',
      origin: 'https://evil.example',
    },
    data: {},
  });
  expect(evilOriginResponse.status()).toBe(403);
});
