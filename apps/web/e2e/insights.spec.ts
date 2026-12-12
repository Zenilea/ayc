import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'insights@e2e.test' } });

test('an answer appears in insights, the four-course plan, and topic search', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  const firstQuestion = page.locator('article').first();
  await saveAfter(page, () => firstQuestion.getByRole('radio').first().check());

  await gotoReady(page, '/me');
  await expect(page.getByRole('heading', { name: 'Accuracy' })).toBeVisible();
  await expect(page.getByText(/\d\/1 correct \(\d+%\)/).first()).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Practise these next' }),
  ).toBeVisible();

  await gotoReady(page, '/plan');
  await expect(page.getByRole('heading', { name: 'Study plan' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();

  const searchbox = page.getByRole('searchbox', {
    name: 'Search courses and topics',
  });
  await searchbox.fill('Interaction of Heredity and Environment');
  await expect(searchbox).toHaveValue(
    'Interaction of Heredity and Environment',
  );
  await page.getByRole('button', { name: 'Go' }).click();
  // The exact query, so a search that lost the typed text (`?q=`) fails here.
  await expect(page).toHaveURL(
    /\/search\?q=Interaction\+of\+Heredity\+and\+Environment$/,
  );
  await expect(
    page.getByRole('region', { name: 'Topics' }).getByRole('link', {
      name: 'Interaction of Heredity and Environment',
      exact: true,
    }),
  ).toBeVisible();
});
