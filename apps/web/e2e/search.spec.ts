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
  const questionLink = questionResults.getByRole('link', {
    name: `${question.topicId} practice question`,
    exact: true,
  });
  await expect(questionLink).toHaveAccessibleDescription(/^AP Biology\./);
  await expect(questionLink).toHaveAttribute(
    'href',
    `/c/biology/u/1/t/${question.topicId}`,
  );
});
