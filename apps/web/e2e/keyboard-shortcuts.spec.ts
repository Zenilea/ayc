import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'keyboard-shortcuts@e2e.test' },
});

test('desktop practice and flashcards show keyboard hints and controls', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  const multipleChoice = page.getByRole('region', { name: 'Multiple choice' });
  await expect(
    multipleChoice.getByText(
      'Choose an answer with 1-4 or A-D, then press Enter.',
      { exact: true },
    ),
  ).toBeVisible();
  await page.getByText('Practice options', { exact: true }).click();
  await expect(
    page.getByLabel('Keyboard answer shortcuts', { exact: true }),
  ).toBeVisible();

  await gotoReady(page, '/c/biology/u/1/t/1.1/flashcards');
  const flashcards = page.getByRole('region', { name: 'Flashcard study' });
  await expect(flashcards).toHaveAttribute('data-flashcards-hydrated', 'true');
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(
    flashcards.getByRole('button', { name: 'Still learning' }).locator('kbd'),
  ).toBeVisible();
  await expect(
    flashcards.getByRole('button', { name: 'Got it' }).locator('kbd'),
  ).toBeVisible();
});
