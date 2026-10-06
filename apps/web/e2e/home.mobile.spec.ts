import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'home-height@e2e.test' } });

test('Home stays under 2,300 pixels on Pixel 7', async ({ page }) => {
  await gotoReady(page, '/');
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(2300);
});

test('Home labels the mistake notebook count separately from questions due', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const firstQuestion = page
    .getByRole('region', { name: 'Your practice set' })
    .getByRole('article');
  await saveAfter(page, () =>
    firstQuestion.locator('input[type="radio"][value="A"]').check(),
  );

  await gotoReady(page, '/review');
  await expect(page.getByRole('radio')).toHaveCount(4);
  await saveAfter(page, () =>
    page.locator('input[type="radio"][value="D"]').check(),
  );

  await gotoReady(page, '/');
  const dueSection = page.getByRole('region', { name: 'Due today' });
  await expect(
    dueSection.getByRole('link', { name: '0 missed questions due' }),
  ).toBeVisible();
  await expect(
    dueSection.getByRole('link', {
      name: 'Mistake notebook: 1 saved question',
    }),
  ).toBeVisible();
});
