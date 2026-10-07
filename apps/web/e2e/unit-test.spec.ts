import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'unit-test@e2e.test',
    'x-ayc-dev-mock-count': '4',
  },
});

test('takes a unit test and sees its topic report on the unit page', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1');
  const start = page.getByRole('button', { name: /Start unit test/ });
  const reportHeading = page.getByRole('heading', {
    name: 'Unit 1 test report',
  });
  await expect(
    page.locator('[data-exam-launcher-hydrated="true"]'),
  ).toBeVisible();
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await start.click();
  expect((await started).ok()).toBe(true);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await expect(page.getByText('Question 1 of 4')).toBeVisible();
  for (let i = 0; i < 4; i++) {
    const optionA = page.getByRole('radio').first();
    const answerSaved = page.waitForResponse(
      (response) =>
        response.url().endsWith('/answers') &&
        response.request().method() === 'POST',
    );
    await optionA.check();
    expect((await answerSaved).ok()).toBe(true);
    await expect(
      page.getByRole('button', {
        name: new RegExp(`Question ${i + 1}.*answered`),
      }),
    ).toBeVisible();
    if (i < 3)
      await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Submit test' })
    .click();
  await expect(reportHeading).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Accuracy by topic' }),
  ).toBeVisible();
  const reportGuidance = page
    .getByText(/Answer \d+ more questions? in .+ to estimate a weakest topic\./)
    .or(page.getByRole('link', { name: 'Practise your weakest topic' }));
  await expect(reportGuidance).toBeVisible();
  await expect(page.getByText(/Estimated AP score/)).toHaveCount(0);
  await gotoReady(page, '/c/biology/u/1');
  await expect(page.getByText(/Last unit test: \d+ of 4/)).toBeVisible();
});
