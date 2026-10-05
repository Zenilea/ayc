import { expect, test } from '@playwright/test';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'mock-exam@e2e.test', 'x-ayc-dev-mock-count': '4' } });

test('takes and reviews a short mock exam', async ({ page }) => {
  await page.goto('/c/biology/mock-exam');
  await page.getByRole('button', { name: /Start half/ }).click();
  await expect(page.getByRole('heading', { name: /mock exam/i })).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const saved = page.waitForResponse((response) => response.url().includes('/answers') && response.request().method() === 'POST');
    await page.getByRole('button').filter({ hasText: /^A/ }).first().click();
    expect((await saved).ok()).toBeTruthy();
    if (i === 0) await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Submit exam' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit exam' }).click();
  await expect(page.getByRole('heading', { name: 'Mock exam report' })).toBeVisible();
  await expect(page.getByText(/Estimated AP score: [1-5] out of 5/)).toBeVisible();
});
