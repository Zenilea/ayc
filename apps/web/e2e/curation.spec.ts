import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';
import { z } from 'zod';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'curation@e2e.test' } });

test('owner can approve a candidate and flag it from its topic page', async ({
  page,
}) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.abort(),
  );
  const seeded = await page.request.post('/api/test/seed-curation', {
    headers: { 'content-type': 'application/json' },
  });
  expect(seeded.ok()).toBeTruthy();
  const candidate = z
    .object({ youtubeId: z.string() })
    .parse(await seeded.json());
  await gotoReady(page, '/curate');
  await expect(
    page.getByRole('heading', { name: 'Curate videos' }),
  ).toBeVisible();
  await page
    .locator('article')
    .filter({ has: page.locator(`iframe[src*="${candidate.youtubeId}"]`) })
    .getByRole('button', { name: /Approve/ })
    .click();
  await expect(page.getByText('Nothing waiting for review')).toBeVisible();
  await gotoReady(page, '/c/biology/u/1/t/1.1');
  await expect(page.getByRole('heading', { name: 'Video' })).toBeVisible();
  await page
    .getByRole('link', { name: 'Something off with this video?' })
    .click();
  await expect(page.getByText('No video picked yet')).toBeVisible();
});

test('manual add approves a video immediately', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.abort(),
  );
  const manualId = crypto.randomUUID().replaceAll('-', '').slice(0, 11);
  await gotoReady(page, '/curate');
  await page.getByRole('combobox', { name: 'Course' }).selectOption('biology');
  await page.getByRole('combobox', { name: 'Topic' }).selectOption('1.1');
  await page.getByRole('textbox', { name: 'YouTube URL or ID' }).fill(manualId);
  await page.getByRole('button', { name: 'Add approved video' }).click();
  await gotoReady(page, '/c/biology/u/1/t/1.1');
  await expect(page.getByRole('heading', { name: 'Video' })).toBeVisible();
});
