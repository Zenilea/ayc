import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'flashcards-mobile@e2e.test' },
});

test('mobile flashcards keep the prompt visible and hide keyboard hints', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1/flashcards');
  await expect(page.locator('[data-flashcards-hydrated="true"]')).toBeVisible();
  const prompt = await page
    .getByText('Prompt', { exact: true })
    .locator('..')
    .locator('..')
    .textContent();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByText('Prompt', { exact: true })).toBeVisible();
  await expect(page.getByText('Answer', { exact: true })).toBeVisible();
  expect(
    await page.locator('section[aria-label="Flashcard study"]').textContent(),
  ).toContain(prompt?.trim());
  const hint = page
    .getByRole('button', { name: 'Still learning' })
    .locator('kbd');
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveClass(/pointer-coarse:hidden/);
  await expect
    .poll(() => hint.evaluate((element) => getComputedStyle(element).display))
    .toBe('none');
  await expect(
    page.getByRole('button', { name: 'Still learning' }),
  ).toHaveAttribute('aria-keyshortcuts', '1');
  await saveAfter(
    page,
    () => page.getByRole('button', { name: 'Got it' }).click(),
    { urlPattern: /\/api\/flashcards\/rate$/, status: 200 },
  );
  await expect(page.getByText('Card 2 of 6')).toBeVisible();
});
