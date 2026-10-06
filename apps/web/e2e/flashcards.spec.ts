import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'flashcards@e2e.test' } });

async function rateCard(
  page: import('@playwright/test').Page,
  rating: 'Still learning' | 'Got it',
) {
  await saveAfter(
    page,
    () => page.getByRole('button', { name: rating, exact: true }).click(),
    { urlPattern: /\/api\/flashcards\/rate$/, status: 200 },
  );
}

async function revealAfterHydration(
  page: import('@playwright/test').Page,
  answer: string,
  trigger: () => Promise<unknown>,
) {
  const back = page.getByText(answer, { exact: true });
  await expect(page.locator('[data-flashcards-hydrated="true"]')).toBeVisible();
  await trigger();
  await expect(back).toBeVisible();
}

test('topic flashcards flip, rate, finish, and repeat only cards still being learned', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1');
  await page.getByRole('link', { name: 'Flashcards (6)' }).click();
  await expect(page.locator('[data-flashcards-hydrated="true"]')).toBeVisible();
  await expect(page.getByText('Card 1 of 6')).toBeVisible();
  await revealAfterHydration(
    page,
    'Oxygen pulls shared electrons more strongly, giving it a partial negative charge ' +
      'and the hydrogens partial positive charges.',
    () => page.getByRole('button', { name: 'Show answer' }).click(),
  );
  const shortcutHint = page
    .getByRole('button', { name: /Still learning/ })
    .locator('kbd');
  await expect(shortcutHint).toHaveCount(1);
  await expect(shortcutHint).toHaveClass(/pointer-coarse:hidden/);
  await expect(shortcutHint).toBeVisible();
  await rateCard(page, 'Got it');
  await expect(page.getByText('Card 2 of 6')).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await rateCard(page, 'Still learning');
  for (let card = 3; card <= 6; card += 1) {
    await page.getByRole('button', { name: 'Show answer' }).click();
    await rateCard(page, 'Got it');
  }
  await expect(
    page.getByRole('heading', { name: '5 got it, 1 still learning' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go again' }).click();
  await expect(page.getByText('Card 1 of 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
});

test('the Space and 2 keys flip and rate a card, and course page shows the due count', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.2/flashcards');
  await revealAfterHydration(
    page,
    'Carbon can form four covalent bonds, allowing stable chains and varied molecular structures.',
    () => page.keyboard.press('Space'),
  );
  await saveAfter(page, () => page.keyboard.press('2'), {
    urlPattern: /\/api\/flashcards\/rate$/,
    status: 200,
  });
  await expect(page.getByText('Card 2 of 6')).toBeVisible();
  await gotoReady(page, '/c/biology');
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeVisible();
  await expect(page.getByText(/\d+ new today · \d+ due/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Study flashcards' }),
  ).toBeVisible();
});
