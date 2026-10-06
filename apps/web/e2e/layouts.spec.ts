import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'layouts@e2e.test' } });

test('unit test and course challenge URLs open their launchers cold', async ({
  page,
}) => {
  await page.goto('/c/biology/mock-exam?kind=unit&unit=1');
  await expect(
    page.getByRole('heading', { name: 'Unit 1 test' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start unit test' }),
  ).toBeVisible();

  await page.goto('/c/biology/mock-exam?kind=challenge');
  await expect(
    page.getByRole('heading', { name: 'Biology course challenge' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start course challenge' }),
  ).toBeVisible();
});

test('biology 1.1 has a lesson and a concealed worked solution', async ({
  page,
}) => {
  await page.goto('/c/biology/u/1/t/1.1');
  await expect(page.getByRole('heading', { name: 'Lesson' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Worked example' }),
  ).toBeVisible();
  const solutionParagraphs = page.locator('details').locator('p');
  await expect(solutionParagraphs.first()).toBeHidden();
  await page.getByText('Show solution').click();
  await expect(solutionParagraphs.first()).toBeVisible();
});

test('Physics 1 topic 3.3 shows solution paragraphs without mobile overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/c/physics-1/u/3/t/3.3');
  await expect(page.getByRole('heading', { name: 'Lesson' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Worked example' }),
  ).toBeVisible();
  await page.getByText('Show solution').click();

  const solutionParagraphs = page.locator('details').locator('p');
  await expect(solutionParagraphs).toHaveCount(2);
  await expect(solutionParagraphs.nth(0)).toBeVisible();
  await expect(solutionParagraphs.nth(1)).toBeVisible();
  const documentWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(documentWidth).toBeLessThanOrEqual(390);
});

test('unknown pages use the branded recovery page', async ({ page }) => {
  await page.goto('/this-page-does-not-exist');
  await expect(
    page.getByRole('heading', { name: 'We couldn’t find that page' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Today' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('mobile header keeps navigation and search on one row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
  const rowCount = await page
    .locator('header > div > *')
    .evaluateAll((items) => {
      const tops = items.map((item) =>
        Math.round(item.getBoundingClientRect().top),
      );
      return new Set(tops).size;
    });
  expect(rowCount).toBe(1);
});

test('a saved correct answer raises the course card mastery ring', async ({
  page,
}) => {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/biology/1.1.json',
    ),
    'utf8',
  );
  const question = (
    JSON.parse(raw) as {
      kind: string;
      answer?: string;
      options?: { key: string }[];
    }[]
  ).find((item) => item.kind === 'mcq');
  if (!question?.answer || !question.options)
    throw new Error('Biology 1.1 needs a keyed MCQ for the mastery test.');
  const correctIndex = question.options.findIndex(
    (option) => option.key === question.answer,
  );
  expect(correctIndex).toBeGreaterThanOrEqual(0);

  await page.goto('/c/biology/u/1/t/1.1/practice');
  const firstQuestion = page.locator('article').first();
  await saveAfter(page, () =>
    firstQuestion
      .getByRole('radio')
      .nth(correctIndex ?? 0)
      .check(),
  );
  await page.goto('/');
  await expect(
    page.getByRole('img', { name: /AP Biology mastery: [1-9]\d*%/ }),
  ).toBeVisible();
});
