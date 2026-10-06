import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'search@e2e.test' } });

test('search indexes question stems and keeps the query in the header', async ({
  page,
}) => {
  const questions = JSON.parse(
    await readFile(
      path.join(
        process.cwd(),
        '../../packages/content/questions/biology/1.1.json',
      ),
      'utf8',
    ),
  ) as { kind: string; stem: string; topicId: string }[];
  const question = questions.find((item) => item.kind === 'mcq')!;
  await gotoReady(page, `/search?q=${encodeURIComponent(question.stem)}`);

  await expect(page.getByRole('searchbox')).toHaveValue(question.stem);
  const questionResults = page.getByRole('region', {
    name: 'Practice questions',
  });
  await expect(questionResults).toBeVisible();
  const questionLink = questionResults.getByRole('link').first();
  await expect(questionLink).toHaveAccessibleName(
    question.stem.split(/\r?\n/, 1)[0]!.trim(),
  );
  await expect(questionLink).toHaveAccessibleDescription(
    /^AP Biology, .+\. .+\./,
  );
  await expect(questionLink).toHaveAttribute(
    'href',
    `/c/biology/u/1/t/${question.topicId}`,
  );
});

test('broad search starts compact and can expand each result group', async ({
  page,
}) => {
  await gotoReady(page, '/search?q=enzyme');
  const lessons = page.getByRole('region', { name: 'Lessons' });
  const flashcards = page.getByRole('region', { name: 'Flashcards' });
  await expect(flashcards).toContainText('1 matching card');
  await expect(flashcards).not.toContainText('1 matching cards');
  await expect(lessons.getByRole('heading')).toContainText(/\(\d+\)/);
  const expand = lessons.getByRole('button', { name: /^Show all \d+$/ });
  await expect(expand).toBeVisible();

  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(2500);
  await expand.click();
  const collapse = lessons.getByRole('button', {
    name: 'Show fewer',
    exact: true,
  });
  await expect(collapse).toBeVisible();
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
});
