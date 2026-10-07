import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'mobile-core@e2e.test' } });

test('mobile core flows cover home, learning, practice, exams, review, and tutor', async ({
  page,
}) => {
  await gotoReady(page, '/');
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.getByRole('link', { name: 'Tutor' })).toBeVisible();
  await expect(
    navigation.getByRole('link', { name: 'My learning', exact: true }),
  ).toBeVisible();
  const search = page.getByRole('searchbox', {
    name: 'Search courses and topics',
  });
  await expect(search).toBeVisible();
  const searchBox = await search.boundingBox();
  const navBox = await navigation.boundingBox();
  const headerBox = await page.locator('header').first().boundingBox();
  expect(searchBox?.width).toBeGreaterThanOrEqual(200);
  expect(searchBox!.y).toBeGreaterThan(navBox!.y);
  expect(headerBox!.height).toBeLessThanOrEqual(150);

  await gotoReady(page, '/c/biology');
  await expect(page.getByRole('heading', { name: 'AP Biology' })).toBeVisible();
  await gotoReady(page, '/c/biology/u/1');
  await expect(
    page.getByRole('heading', { name: 'Explore the topics' }),
  ).toBeVisible();
  await gotoReady(page, '/c/biology/u/1/t/1.1');
  await expect(page.getByRole('heading', { name: 'Lesson' })).toBeVisible();

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  await saveAfter(page, () => page.getByRole('radio').first().check());

  await gotoReady(page, '/c/biology/u/1/t/1.1/flashcards');
  await expect(page.locator('[data-flashcards-hydrated="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible();

  await gotoReady(page, '/c/biology/mock-exam');
  await expect(
    page.locator('[data-exam-launcher-hydrated="true"]'),
  ).toBeVisible();
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /Start half/ }).click();
  expect((await started).status()).toBe(201);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await page
    .getByRole('button', { name: 'Submit Section I', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Submit Section I?' })
    .getByRole('button', { name: 'Continue to Section II' })
    .click();
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await saveAfter(
    page,
    async () => {
      const response = page.getByLabel('Your response');
      await response.fill('This response explains the observed effect.');
      await response.press('Tab');
    },
    { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
  );
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Submit Section II?' })
    .getByRole('button', { name: 'Submit exam' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();

  await gotoReady(page, '/review');
  await expect(page.getByRole('heading', { name: /Review/ })).toBeVisible();
  await gotoReady(page, '/tutor');
  await expect(page.getByRole('heading', { name: /Tutor/ })).toBeVisible();
});
