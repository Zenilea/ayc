import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'progress@e2e.test' } });

test('answering a question starts a 1-day streak and counts toward the daily goal', async ({
  page,
}) => {
  await gotoReady(page, '/me');
  await expect(page.getByText('0 of 10 questions today')).toBeVisible();
  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  await saveAfter(page, () =>
    page.locator('article').first().getByRole('radio').first().check(),
  );
  await expect(page.getByText('1 answered')).toBeVisible();

  await gotoReady(page, '/me');
  await expect(
    page.getByText('Current streak').locator('xpath=following-sibling::dd'),
  ).toHaveText('1 day');
  await expect(page.getByText('1 of 10 questions today')).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: '1 of 10 questions answered today' }),
  ).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([]);
});

test('home shows the daily goal and all four exam dates', async ({ page }) => {
  await gotoReady(page, '/');
  await expect(page.getByRole('heading', { name: 'Daily goal' })).toBeVisible();
  const dates = [
    ['AP Biology', 'Mon, May 3 2027, afternoon'],
    ['AP Physics 1', 'Wed, May 5 2027, afternoon'],
    ['AP Calculus BC', 'Mon, May 10 2027, morning'],
    ['AP Psychology', 'Fri, May 14 2027, afternoon'],
  ];
  for (const [title, when] of dates) {
    const line = page
      .getByRole('listitem')
      .filter({ hasText: `${title} exam` })
      .filter({ hasText: when });
    await expect(line).toBeVisible();
    await expect(line).toHaveText(
      /exam (in \d+ days|tomorrow|today|has happened) ·/,
    );
  }
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([]);
});
