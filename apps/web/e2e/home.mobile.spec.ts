import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'home-height@e2e.test' } });

type BankItem = {
  id: string;
  kind: string;
  answer?: string;
  options?: { key: string }[];
};

test('Home stays under 1,450 pixels on Pixel 7', async ({ page }) => {
  await gotoReady(page, '/');
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(1450);
  await expect(
    page.getByRole('heading', {
      name: 'Continue where you left off',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Due today' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Your courses' }),
  ).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'More for today' }),
  ).toBeVisible();
});

test('course titles wrap without colliding with their course details on Pixel 7', async ({
  page,
}) => {
  await gotoReady(page, '/');
  const courses = page.getByRole('region', { name: 'Your courses' });
  for (const title of [
    'AP Biology',
    'AP Physics 1',
    'AP Calculus BC',
    'AP Psychology',
  ]) {
    const heading = courses.getByRole('heading', {
      name: title,
      exact: true,
    });
    await expect(heading).toBeVisible();
    const spacing = await heading.evaluate((element) => {
      const titleBottom = element.getBoundingClientRect().bottom;
      const meta = element.parentElement?.querySelector('p');
      return meta
        ? meta.getBoundingClientRect().top - titleBottom
        : Number.NEGATIVE_INFINITY;
    });
    expect(spacing).toBeGreaterThanOrEqual(0);
  }
});

test('Home labels the mistake notebook count separately from questions due', async ({
  page,
}) => {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/biology/1.1.json',
    ),
    'utf8',
  );
  const bank = JSON.parse(raw) as BankItem[];
  const question = bank.find((item) => item.kind === 'mcq')!;
  const wrongKey = question.options!.find(
    (option) => option.key !== question.answer,
  )!.key;

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const multipleChoice = page.getByRole('region', { name: 'Multiple choice' });
  const firstQuestion = multipleChoice.locator(
    `article[aria-labelledby="${question.id}-stem"]`,
  );
  await saveAfter(page, () =>
    firstQuestion.locator(`input[type="radio"][value="${wrongKey}"]`).check(),
  );

  await gotoReady(page, '/');
  const dueSection = page.getByRole('region', { name: 'Due today' });
  await expect(
    dueSection.getByRole('link', { name: '0 missed questions due' }),
  ).toBeVisible();
  await expect(
    dueSection.getByRole('link', {
      name: 'Mistake notebook: 1 saved question',
    }),
  ).toBeVisible();
});
