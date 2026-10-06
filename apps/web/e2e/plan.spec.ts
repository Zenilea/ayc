import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'plan@e2e.test' } });

test('the plan shows a paced topic for today and the rest of the week', async ({
  page,
}) => {
  await gotoReady(page, '/plan');
  await expect(
    page.getByRole('heading', { name: 'Study plan', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'This week' })).toBeVisible();
  await expect(page.locator('a[href="/c/biology/u/1/t/1.1"]')).toBeVisible();
});
