import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export const accessibilityPages = [
  '/',
  '/c/biology',
  '/c/biology/u/1',
  '/c/biology/u/1/t/1.1',
  '/c/biology/u/1/t/1.1/practice',
  '/c/biology/u/1/t/1.1/flashcards',
  '/c/biology/flashcards',
  '/c/biology/mock-exam',
  '/me',
  '/me/mistakes',
  '/plan',
  '/search?q=cell',
  '/review',
  '/tutor',
  '/curate',
  '/not-a-real-page',
] as const;

export async function expectAccessible(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const serious = results.violations.filter((violation) =>
    ['serious', 'critical'].includes(violation.impact ?? ''),
  );
  expect(serious, `${label}: ${JSON.stringify(serious)}`).toEqual([]);
}

export async function runStaticAccessibilitySweep(page: Page) {
  for (const path of accessibilityPages) {
    await gotoReady(page, path);
    await expectAccessible(page, path);
  }
}

export async function checkAccessibleStudyStates(page: Page) {
  await gotoReady(page, '/c/biology/mock-exam');
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Start half-length exam' }).click();
  expect((await created).status()).toBe(201);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await expectAccessible(page, 'mock exam in progress');

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const question = page
    .getByRole('region', { name: 'Multiple choice' })
    .getByRole('article')
    .first();
  const option = question.locator('input[type="radio"]').first();
  const storedKey = await option.getAttribute('value');
  expect(storedKey).toBeTruthy();
  await saveAfter(page, () => option.check());
  await expect(question.locator('fieldset p')).not.toHaveCount(0);
  await expectAccessible(page, 'practice answer revealed');

  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const frq = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await frq
    .locator('textarea')
    .fill('Memory encoding stores information so it can be retrieved later.');
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Check my answer' }).click(),
  );
  await saveAfter(
    page,
    () => frq.getByRole('button', { name: 'Grade my answer' }).click(),
    { urlPattern: /\/api\/frq-grades$/ },
  );
  await expect(frq.getByRole('heading', { name: 'AI grade' })).toBeVisible();
  await expectAccessible(page, 'graded free-response answer');
}
