import { expect, test } from '@playwright/test';
import { saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'frq-grading@e2e.test' } });

test('a saved FRQ can be AI graded and the grade is restored after reload', async ({
  page,
}) => {
  const url = '/c/psychology/u/1/t/1.1/practice';
  await page.goto(url);
  const frq = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await frq
    .locator('textarea')
    .fill('Memory encoding stores information so it can be retrieved later.');
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Check my answer' }).click(),
  );
  await frq.getByRole('button', { name: 'Grade my answer' }).click();
  await expect(frq.getByRole('heading', { name: 'AI grade' })).toBeVisible();
  await expect(frq.getByText(/\d+ of \d+ points/)).toBeVisible();
  await page.reload();
  const restored = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await expect(
    restored.getByRole('heading', { name: 'AI grade' }),
  ).toBeVisible();
  await expect(restored.getByText(/\d+ of \d+ points/)).toBeVisible();
});
