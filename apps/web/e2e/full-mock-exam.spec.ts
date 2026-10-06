import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'full-mock-exam@e2e.test',
    'x-ayc-dev-mock-count': '4',
  },
});

test('a full mock includes Section II grading in its composite estimate', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/mock-exam');
  await page.getByRole('button', { name: 'Start full-length exam' }).click();
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  for (let index = 0; index < 3; index++) {
    await page.locator('input[type="radio"][value="A"]').check();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.locator('input[type="radio"][value="A"]').check();
  await page
    .getByRole('complementary')
    .getByRole('button', { name: 'Submit Section I', exact: true })
    .click();
  const confirm = page.getByRole('dialog', { name: 'Submit Section I?' });
  await saveAfter(
    page,
    () =>
      confirm.getByRole('button', { name: 'Continue to Section II' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await saveAfter(
    page,
    async () => {
      const response = page.getByLabel('Your response');
      await response.fill(
        'The response describes the relevant biological process and explains its effect.',
      );
      await response.press('Tab');
    },
    { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
  );
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  const confirmFrq = page.getByRole('dialog', { name: 'Submit Section II?' });
  await saveAfter(
    page,
    () => confirmFrq.getByRole('button', { name: 'Submit exam' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(page).toHaveURL(/\/c\/biology\/mock-exam\/[0-9a-f-]+$/, {
    timeout: 60_000,
  });
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByRole('heading', { name: 'Section II results' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Section II results' }),
  ).toContainText(/\d+ of \d+ points/, { timeout: 20_000 });
  await expect(
    page.getByText(/Composite AP estimate: \d out of 5/),
  ).toBeVisible({ timeout: 20_000 });
});
