import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  expectMcqFeedback,
  gotoReady,
  reloadReady,
  saveAfter,
} from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'practice-repeat@e2e.test' },
});

async function topicQuestionCount(topic: string): Promise<number> {
  const file = path.join(
    process.cwd(),
    '../../packages/content/questions/psychology',
    `${topic}.json`,
  );
  const questions = JSON.parse(await readFile(file, 'utf8')) as unknown[];
  return questions.length;
}

test('practice can be repeated with shuffled options while saved attempts remain', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  const set = page.locator('main [data-hydrated="true"]');
  await expect(set).toBeVisible();
  const multipleChoice = set.getByRole('region', { name: 'Multiple choice' });
  const question = multipleChoice.getByRole('article').first();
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
  await set.getByText('Practice options', { exact: true }).click();
  await page.getByRole('button', { name: 'Practise again' }).click();

  await expect(page.getByText('0 answered')).toBeVisible();
  const repeatedQuestion = multipleChoice.getByRole('article').first();
  const repeatedQuestionId =
    await repeatedQuestion.getAttribute('aria-labelledby');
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
  const wrongKey = await wrongOption.getAttribute('value');
  expect(wrongKey).toBeTruthy();
  await saveAfter(page, () => wrongOption.check());
  await expectMcqFeedback(repeatedQuestion, wrongKey!, correctKey!);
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
    page
      .locator(`article[aria-labelledby="${repeatedQuestionId}"]`)
      .locator(`input[type="radio"][value="${savedOption}"]`),
  ).toBeChecked();
  const restoredQuestion = multipleChoice.locator(
    `article[aria-labelledby="${repeatedQuestionId}"]`,
  );
  await expectMcqFeedback(restoredQuestion, savedOption!, correctKey!);
});

test('one-at-a-time practice can use 1-4 keyboard shortcuts', async ({
  page,
}) => {
  const questionCount = await topicQuestionCount('2.1');
  await gotoReady(page, '/c/psychology/u/2/t/2.1/practice');
  const set = page.locator('main [data-hydrated="true"]');
  await expect(set).toBeVisible();
  await set.getByText('Practice options', { exact: true }).click();
  await expect(set.getByLabel('All questions')).not.toBeChecked();
  await expect(set.getByLabel('Keyboard answer shortcuts')).toBeChecked();

  await saveAfter(page, async () => {
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
  });
  await expect(page.getByText('1 answered')).toBeVisible();
  await expect(set.getByText(`Question 1 of ${questionCount}`)).toBeVisible();
});
