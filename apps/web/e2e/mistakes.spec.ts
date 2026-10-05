import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'mistakes@e2e.test' } });

type Mcq = { id: string; stem: string; kind: string; answer?: string; options?: { key: string; text: string; rationale: string }[] };

test('a missed question can be retried from the notebook and drops off after a correct save', async ({ page }) => {
  const raw = await readFile(path.join(process.cwd(), '../../packages/content/questions/biology/1.1.json'), 'utf8');
  const bank = JSON.parse(raw) as Mcq[];
  const question = bank.find((item) => item.kind === 'mcq')!;
  const keys = question.options!.map((option) => option.key);
  const correctIndex = keys.indexOf(question.answer!);
  const wrongIndex = (correctIndex + 1) % keys.length;

  await page.goto('/c/biology/u/1/t/1.1/practice');
  const practiceQuestion = page.locator('article').filter({ hasText: question.stem }).first();
  await saveAfter(page, () => practiceQuestion.getByRole('radio').nth(wrongIndex).check());
  await page.goto('/me/mistakes');
  const retry = page.locator('article').filter({ hasText: question.stem }).first();
  await expect(retry).toBeVisible();
  await saveAfter(page, () => retry.getByRole('radio').nth(correctIndex).check());
  await expect(retry.getByText('Correct. Read the notes above, then carry on.')).toBeVisible();
  await page.reload();
  await expect(page.locator('article').filter({ hasText: question.stem })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No mistakes to revisit.' })).toBeVisible();
});
