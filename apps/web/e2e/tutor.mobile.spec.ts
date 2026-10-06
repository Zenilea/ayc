import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'tutor-mobile@e2e.test' } });

test('the tutor dock opens and fits on a topic page on Pixel 7', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/1/t/1.1');
  await page.getByRole('button', { name: 'Ask the tutor' }).click();

  const dock = page.getByRole('dialog');
  await expect(dock).toBeVisible();
  await expect(dock.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(dock.getByLabel('Ask the tutor')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});

test('the tutor page has grouped course topics and fits on Pixel 7', async ({
  page,
}) => {
  await gotoReady(page, '/tutor');

  const workspace = page.getByRole('region', { name: 'Tutor workspace' });
  const course = workspace.getByLabel('Course', { exact: true });
  const topic = workspace.getByLabel('Topic', { exact: true });
  await expect(course).toBeVisible();
  await expect(topic).toBeVisible();
  await expect(topic.locator('optgroup')).toHaveCount(1);
  await course.selectOption('physics-1');
  const selectedCourseTitle = await course
    .locator('option:checked')
    .textContent();
  await expect(topic.locator('optgroup')).toHaveAttribute(
    'label',
    selectedCourseTitle?.trim() ?? '',
  );
  await expect(workspace.getByLabel('Tutor conversation')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
});
