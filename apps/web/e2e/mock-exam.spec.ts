import { expect, test } from '@playwright/test';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'mock-exam@e2e.test',
    'x-ayc-dev-mock-count': '4',
  },
});

test('takes and reviews a short mock exam', async ({ page }) => {
  await page.goto('/c/biology/mock-exam');
  const startHalf = page.getByRole('button', { name: /Start half/ });
  const examHeading = page.getByRole('heading', { name: /mock exam/i });
  await expect(async () => {
    await startHalf.click();
    await expect(examHeading).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  for (let i = 0; i < 2; i++) {
    const optionA = page.getByRole('button').filter({ hasText: /^A/ }).first();
    await expect(async () => {
      await optionA.click();
      await expect(optionA).toHaveAttribute('aria-pressed', 'true', {
        timeout: 1_000,
      });
    }).toPass({ timeout: 15_000 });
    await expect(
      page.getByRole('button', { name: `Question ${i + 1}, answered` }),
    ).toBeVisible();
    if (i === 0)
      await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Submit exam' }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Submit exam' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expect(
    page.getByText(/Estimated AP score: [1-5] out of 5/),
  ).toBeVisible();
});
