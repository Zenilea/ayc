import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'mistakes@e2e.test' } });

type Mcq = {
  id: string;
  stem: string;
  kind: string;
  answer?: string;
  options?: { key: string; text: string; rationale: string }[];
};

async function saveAfterHydration(
  page: import('@playwright/test').Page,
  radio: import('@playwright/test').Locator,
  reveal: import('@playwright/test').Locator,
) {
  // Keep response waits short while toPass retries. Once React has picked the answer,
  // the radio is checked and disabled, so a retry waits for the reveal instead of saving twice.
  page.setDefaultTimeout(1_000);
  try {
    await expect(async () => {
      if (await reveal.isVisible().catch(() => false)) return;
      const wasPicked =
        (await radio.isChecked().catch(() => false)) &&
        (await radio.isDisabled().catch(() => false));
      if (wasPicked) {
        await expect(reveal).toBeVisible({ timeout: 1_000 });
        return;
      }
      await saveAfter(page, () => radio.check({ timeout: 1_000 }));
      await expect(reveal).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
  } finally {
    page.setDefaultTimeout(30_000);
  }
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
  const keys = question.options!.map((option) => option.key);
  const correctIndex = keys.indexOf(question.answer!);
  const wrongIndex = (correctIndex + 1) % keys.length;

  await page.goto('/c/biology/u/1/t/1.1/practice');
  const practiceQuestion = page
    .locator('article')
    .filter({ hasText: question.stem })
    .first();
  const wrongReveal = practiceQuestion.getByText(
    `Not quite. The answer is ${question.answer}. Read the notes above, then try the next one.`,
    { exact: true },
  );
  await saveAfterHydration(
    page,
    practiceQuestion.getByRole('radio').nth(wrongIndex),
    wrongReveal,
  );
  await page.goto('/me/mistakes');
  await page.locator('details summary').first().click();
  const retry = page
    .locator('article')
    .filter({ hasText: question.stem })
    .first();
  await expect(retry).toBeVisible();
  const correctReveal = retry.getByText(
    'Correct. Read the notes above, then carry on.',
    { exact: true },
  );
  await saveAfterHydration(
    page,
    retry.getByRole('radio').nth(correctIndex),
    correctReveal,
  );
  await page.reload();
  await expect(
    page.locator('article').filter({ hasText: question.stem }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No mistakes to revisit.' }),
  ).toBeVisible();
});
