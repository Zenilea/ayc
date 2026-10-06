import { expect, test } from '@playwright/test';
import { gotoReady, reloadReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'mock-exam@e2e.test',
    'x-ayc-dev-mock-count': '4',
  },
});

test('takes and reviews a short mock exam', async ({ page }) => {
  await gotoReady(page, '/c/biology/mock-exam');
  const startHalf = page.getByRole('button', { name: /Start half/ });
  await expect(
    page.locator('[data-exam-launcher-hydrated="true"]'),
  ).toBeVisible();
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await startHalf.click();
  expect((await started).ok()).toBe(true);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: /mock exam/i })).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('group').getByRole('radio')).toHaveCount(4);

  const flagSaved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/flags') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Flag for review' }).click();
  expect((await flagSaved).ok()).toBe(true);
  await reloadReady(page);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Flagged for review', exact: true }),
  ).toBeVisible();

  for (let i = 0; i < 2; i++) {
    const optionA = page.locator('input[type="radio"][value="A"]');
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
    if (i === 0)
      await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Submit Section I' }).click();
  const dialog = page.getByRole('dialog', { name: 'Submit Section I?' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Keep working' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Submit Section I' }).click();
  await saveAfter(
    page,
    () =>
      dialog.getByRole('button', { name: 'Continue to Section II' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await saveAfter(
    page,
    async () => {
      const response = page.getByLabel('Your response');
      await response.fill(
        'The response explains the relevant biological process and its effect.',
      );
      await response.press('Tab');
    },
    { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
  );
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  const frqDialog = page.getByRole('dialog', { name: 'Submit Section II?' });
  await expect(frqDialog).toBeVisible();
  await expect(
    frqDialog.getByRole('button', { name: 'Keep working' }),
  ).toBeFocused();
  await saveAfter(
    page,
    () => frqDialog.getByRole('button', { name: 'Submit exam' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page.getByText(/(MCQ-only|Composite) AP estimate: [1-5] out of 5/),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Section II results' }),
  ).toBeVisible();
  const weakest = page.getByRole('link', {
    name: 'Practise your weakest topic',
  });
  if (await weakest.count()) await expect(weakest).toBeVisible();
  else
    await expect(page.getByText(/Answer \d+ more questions in/)).toBeVisible();
  await expect(page.getByText(/Time used: (\d+ min )?\d+ s/)).toBeVisible();
  await expect(
    page.getByText(/Question 1 · (Correct|Incorrect|Unanswered)/),
  ).toBeVisible();
});
