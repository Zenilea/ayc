import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'practice-mobile@e2e.test' },
});

test('mobile practice stays compact and links follow the set', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  console.info(
    'fresh practice page height',
    await page.evaluate(() => ({
      viewport: window.innerWidth,
      height: document.documentElement.scrollHeight,
    })),
  );
  await expect(page.getByText('Question 1 of 10')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Free response' }),
  ).toHaveCount(0);
  await expect(page.locator('main article')).toHaveCount(1);
  await expect(
    page.getByText('Practice options', { exact: true }),
  ).toBeVisible();
  await page.getByText('Practice options', { exact: true }).click();
  const keyboardHint = page.getByText(
    'Choose an answer with 1-4 or A-D, then press Enter.',
    { exact: true },
  );
  await expect(keyboardHint).toHaveCount(1);
  await expect
    .poll(() =>
      keyboardHint.evaluate((element) => getComputedStyle(element).display),
    )
    .toBe('none');
  const shortcutToggle = page.getByLabel('Keyboard answer shortcuts');
  await expect(shortcutToggle).toHaveCount(1);
  await expect
    .poll(() =>
      shortcutToggle.evaluate((element) => getComputedStyle(element).display),
    )
    .toBe('none');
  await page.getByText('Practice options', { exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Previous', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Question 2 of 10')).toBeVisible();
  const radio = page.getByRole('radio').first();
  await page.keyboard.press('a');
  await expect(radio).toBeChecked();
  await saveAfter(page, async () => {
    await page.keyboard.press('Enter');
  });

  const set = page.getByRole('region', { name: 'Your practice set' });
  const official = page.getByRole('complementary', {
    name: 'Official practice',
  });
  expect(
    await set.evaluate(
      (node) =>
        node.compareDocumentPosition(
          document.querySelector('[aria-labelledby="official-heading"]')!,
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBeTruthy();
  await expect(official).toBeVisible();

  await gotoReady(page, '/c/biology/u/1/t/1.1');
  await page.getByRole('button', { name: 'Ask the tutor' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
