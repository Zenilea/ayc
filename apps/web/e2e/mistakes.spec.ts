import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { gotoReady, reloadReady, saveAfter } from './helpers';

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
  const practiceQuestion = page
    .locator('article')
    .filter({ hasText: question.stem })
    .first();
  const wrongReveal = practiceQuestion.getByText(
    `Not quite. The answer is ${question.answer}. Read the notes above, then try the next one.`,
    { exact: true },
  );
  await saveAfterReady(
    page,
    practiceQuestion.locator(`input[type="radio"][value="${wrongKey}"]`),
    wrongReveal,
  );
  await gotoReady(page, '/me/mistakes');
  const retry = page
    .locator('article')
    .filter({ hasText: question.stem })
    .first();
  await expect(retry).toBeVisible();
  const correctReveal = retry.getByText(
    'Correct. Read the notes above, then carry on.',
    { exact: true },
  );
  await saveAfterReady(
    page,
    retry.locator(`input[type="radio"][value="${question.answer}"]`),
    correctReveal,
  );
  await reloadReady(page);
  await expect(
    page.locator('article').filter({ hasText: question.stem }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No mistakes to revisit.' }),
  ).toBeVisible();
});
