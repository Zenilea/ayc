import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'home-height@e2e.test' } });

test('Home stays under 2,300 pixels on Pixel 7', async ({ page }) => {
  await gotoReady(page, '/');
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(2300);
});
