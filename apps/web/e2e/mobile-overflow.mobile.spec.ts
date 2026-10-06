import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'mobile-overflow@e2e.test' },
});

const pages = [
  ['home', '/'],
  ['course', '/c/biology'],
  ['unit', '/c/biology/u/1'],
  ['topic', '/c/biology/u/1/t/1.1'],
  ['practice', '/c/biology/u/1/t/1.1/practice'],
  ['flashcards', '/c/biology/u/1/t/1.1/flashcards'],
  ['mock launcher', '/c/biology/mock-exam'],
  ['review', '/review'],
  ['mistakes', '/me/mistakes'],
  ['my learning', '/me'],
  ['plan', '/plan'],
  ['search', '/search?q=enzyme'],
  ['tutor', '/tutor'],
  ['curate', '/curate'],
] as const;

test('top-level page types fit the Pixel 7 viewport', async ({ page }) => {
  for (const [name, path] of pages) {
    await gotoReady(page, path);
    if (name === 'home') {
      await expect(
        page.getByRole('link', { name: /missed questions due/ }),
      ).toBeVisible();
    }
    const dimensions = await page.evaluate(() => ({
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }));
    expect(
      dimensions.pageWidth,
      `${name} page should not scroll horizontally`,
    ).toBeLessThanOrEqual(dimensions.viewportWidth);
  }
});
