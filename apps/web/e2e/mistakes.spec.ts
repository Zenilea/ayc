import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  expectMcqFeedback,
  gotoReady,
  reloadReady,
  saveAfter,
} from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'mistakes@e2e.test' } });

type Mcq = {
  id: string;
  stem: string;
  kind: string;
  answer?: string;
  options?: { key: string; text: string; rationale: string }[];
};

async function saveAfterReady(
  page: import('@playwright/test').Page,
  radio: import('@playwright/test').Locator,
  reveal: import('@playwright/test').Locator,
) {
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
  await saveAfter(page, () => radio.check());
  await expect(reveal).toBeVisible();
}

test('a missed question can be retried from the notebook and drops off after a correct save', async ({
  page,
}) => {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/biology/1.1.json',
    ),
    'utf8',
  );
  const bank = JSON.parse(raw) as Mcq[];
  const question = bank.find((item) => item.kind === 'mcq')!;
  const wrongKey = question.options!.find(
    (option) => option.key !== question.answer,
  )!.key;

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const multipleChoice = page.getByRole('region', { name: 'Multiple choice' });
  const practiceQuestion = multipleChoice.locator(
    `article[aria-labelledby="${question.id}-stem"]`,
  );
  const correctOptionReveal = practiceQuestion.locator(
    `label:has(input[type="radio"][value="${question.answer}"])`,
  );
  await saveAfterReady(
    page,
    practiceQuestion.locator(`input[type="radio"][value="${wrongKey}"]`),
    correctOptionReveal.getByText('Correct answer', { exact: true }),
  );
  await expectMcqFeedback(practiceQuestion, wrongKey, question.answer!);
  await gotoReady(page, '/me/mistakes');
  const retry = page
    .locator('article')
    .filter({ hasText: question.stem })
    .first();
  await expect(retry).toBeVisible();
  const correctReveal = retry
    .locator(`label:has(input[type="radio"][value="${question.answer}"])`)
    .getByText('Your answer · Correct answer', { exact: true });
  await saveAfterReady(
    page,
    retry.locator(`input[type="radio"][value="${question.answer}"]`),
    correctReveal,
  );
  await expectMcqFeedback(retry, question.answer!, question.answer!);
  await reloadReady(page);
  await expect(
    page.locator('article').filter({ hasText: question.stem }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No mistakes to revisit.' }),
  ).toBeVisible();
});
