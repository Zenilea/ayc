import { expect, test } from '@playwright/test';
import { gotoReady, reloadReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'practice-repeat@e2e.test' },
});

test('practice can be repeated with shuffled options while saved attempts remain', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  const set = page.locator('main [data-hydrated="true"]');
  await expect(set).toBeVisible();
  const question = set.locator('article').first();
  const originalOrder = await question
    .locator('[data-option-letter]')
    .allTextContents();
  const originalOptionOrder = await question
    .locator('fieldset label')
    .allTextContents();

  await saveAfter(page, () =>
    question.locator('input[type="radio"][value="A"]').check(),
  );
  const correctKey = await question
    .locator('label')
    .filter({ hasText: 'Correct answer' })
    .locator('input[type="radio"]')
    .getAttribute('value');
  expect(correctKey).toBeTruthy();
  await expect(page.getByText('1 answered')).toBeVisible();
  await page.getByRole('button', { name: 'Practise again' }).click();

  await expect(page.getByText('0 answered')).toBeVisible();
  const repeatedQuestion = set.locator('article').first();
  await expect(
    repeatedQuestion.locator('input[type="radio"][value="A"]'),
  ).toBeEnabled();
  const repeatedOrder = await repeatedQuestion
    .locator('[data-option-letter]')
    .allTextContents();
  const repeatedOptionOrder = await repeatedQuestion
    .locator('fieldset label')
    .allTextContents();
  expect(repeatedOrder).toEqual(['A', 'B', 'C', 'D']);
  expect(originalOrder).toEqual(['A', 'B', 'C', 'D']);
  expect(repeatedOptionOrder).not.toEqual(originalOptionOrder);

  const wrongOption = repeatedQuestion
    .locator(`input[type="radio"]:not([value="${correctKey}"])`)
    .first();
  await saveAfter(page, () => wrongOption.check());
  const correctLetter = await repeatedQuestion
    .locator('label')
    .filter({ hasText: 'Correct answer' })
    .locator('[data-option-letter]')
    .textContent();
  await expect(
    repeatedQuestion.getByText(
      new RegExp(`Not quite\\. The answer is ${correctLetter}\\.`),
    ),
  ).toBeVisible();
  const savedOption = await repeatedQuestion
    .locator('input:checked')
    .getAttribute('value');
  expect(savedOption).toBeTruthy();
  await expect(page.getByText('1 answered')).toBeVisible();
  await reloadReady(page);
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  await expect(page.getByText('1 answered')).toBeVisible();
  await expect(
    page.locator('article').first().locator('[data-option-letter]'),
  ).toHaveText(['A', 'B', 'C', 'D']);
  await expect(
    page.locator('article').first().locator(`input[value="${savedOption}"]`),
  ).toBeChecked();
  const restoredCorrectLetter = await page
    .locator('article')
    .first()
    .locator('label')
    .filter({ hasText: 'Correct answer' })
    .locator('[data-option-letter]')
    .textContent();
  await expect(
    page
      .locator('article')
      .first()
      .getByText(
        new RegExp(`Not quite\\. The answer is ${restoredCorrectLetter}\\.`),
      ),
  ).toBeVisible();
});

test('one-at-a-time practice can use 1-4 keyboard shortcuts', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/2/t/2.1/practice');
  const set = page.locator('main [data-hydrated="true"]');
  await expect(set).toBeVisible();
  await expect(set.getByLabel('All questions')).not.toBeChecked();
  await expect(set.getByLabel('Keyboard answer shortcuts')).toBeChecked();

  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/attempts') &&
      response.request().method() === 'POST',
  );
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  expect((await saved).status()).toBe(201);
  await expect(page.getByText('1 answered')).toBeVisible();
  await expect(set.getByText('Question 1 of 10')).toBeVisible();
});
