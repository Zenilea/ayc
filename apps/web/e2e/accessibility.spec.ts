import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'accessibility@e2e.test' } });

async function expectAccessible(
  page: import('@playwright/test').Page,
  path: string,
) {
  await gotoReady(page, path);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((violation) =>
    ['serious', 'critical'].includes(violation.impact ?? ''),
  );
  expect(serious, `${path}: ${JSON.stringify(serious)}`).toEqual([]);
}

test('screenshot pages have no serious or critical axe violations', async ({
  page,
}) => {
  // Multi-page axe sweep plus a full mock exam can exceed the default under load.
  test.setTimeout(90_000);
  for (const path of [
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
  ])
    await expectAccessible(page, path);

  await gotoReady(page, '/c/biology/mock-exam');
  const start = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /Start half/ }).click();
  expect((await start).status()).toBe(201);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  const inProgress = await new AxeBuilder({ page }).analyze();
  expect(
    inProgress.violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([]);

  await page.getByRole('button', { name: 'Submit Section I' }).click();
  const submitted = page.waitForResponse(
    (response) =>
      response.url().includes('/api/mock-exams/') &&
      response.url().endsWith('/submit') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Continue to Section II' })
    .click();
  expect((await submitted).status()).toBe(200);
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  const frqSubmitted = page.waitForResponse(
    (response) =>
      response.url().endsWith('/submit') &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('dialog', { name: 'Submit Section II?' })
    .getByRole('button', { name: 'Submit exam', exact: true })
    .click();
  expect((await frqSubmitted).status()).toBe(200);
  // The first dev compile of the report route can take several seconds.
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible({ timeout: 15_000 });
  const report = await new AxeBuilder({ page }).analyze();
  expect(
    report.violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([]);
});
