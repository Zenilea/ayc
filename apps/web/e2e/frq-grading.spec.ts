import { expect, test } from '@playwright/test';
import { gotoReady, reloadReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'frq-grading@e2e.test' } });

async function expectGrade(frq: import('@playwright/test').Locator) {
  await expect(
    frq.getByRole('heading', { name: 'What a full-credit answer shows' }),
  ).toHaveCount(0);
  const grade = frq.getByRole('region', { name: 'AI grade' });
  await expect(grade.getByTestId('ai-grade-total')).toHaveText(
    /\d+ of \d+ points/,
  );
  const criteria = grade.getByRole('list').getByRole('listitem');
  await expect(criteria).toHaveCount(3);
  const firstCriterion = criteria.first().locator('p');
  await expect(firstCriterion).toHaveCount(3);
  await expect(firstCriterion.nth(1)).toHaveText(/\d+ of \d+ points?/);
  const criterionBounds = await firstCriterion.nth(0).boundingBox();
  const scoreBounds = await firstCriterion.nth(1).boundingBox();
  expect(criterionBounds).not.toBeNull();
  expect(scoreBounds).not.toBeNull();
  expect(scoreBounds!.x).toBeGreaterThan(criterionBounds!.x);
}

test('a saved FRQ can be AI graded and the grade is restored after reload', async ({
  page,
}) => {
  const consoleIssues: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      consoleIssues.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) =>
    consoleIssues.push(`pageerror: ${error.message}`),
  );
  const url = '/c/psychology/u/1/t/1.1/practice';
  await gotoReady(page, url);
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
  await expectGrade(frq);
  await reloadReady(page);
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const restored = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await expect(
    restored.getByRole('heading', { name: 'AI grade' }),
  ).toBeVisible();
  await expectGrade(restored);
  expect(consoleIssues).toEqual([]);
});
