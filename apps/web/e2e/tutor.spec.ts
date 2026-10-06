import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'tutor@e2e.test' } });

const topicUrl = '/c/psychology/u/1/t/1.1';

function visibleMockReplies(page: import('@playwright/test').Page) {
  return page
    .getByLabel('Tutor conversation')
    .locator('article:not([aria-hidden="true"])')
    .filter({ hasText: 'Mock tutor reply. I checked the study materials.' });
}

async function openDock(page: import('@playwright/test').Page) {
  await gotoReady(page, topicUrl);
  await page.getByRole('button', { name: 'Ask the tutor' }).click();
  // The dialog heading is the topic title, so assert on the dialog itself rather than
  // hardcoding a title that the content can legitimately change.
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(page.getByLabel('Ask the tutor')).toBeVisible();
}

async function ask(page: import('@playwright/test').Page, message: string) {
  await page.getByLabel('Ask the tutor').fill(message);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Tutor', { exact: true }).last()).toBeVisible();
}

test('the tutor dock offers all five modes and marks the active one', async ({
  page,
}) => {
  await openDock(page);
  const group = page.getByRole('group', { name: 'Tutor mode' });
  for (const label of [
    'Explain it',
    'Quiz me',
    'Walk me through this unit',
    'Check my FRQ',
    'Teach it back to me',
  ]) {
    await expect(group.getByRole('button', { name: label })).toBeVisible();
  }
  await expect(
    group.getByRole('button', { name: 'Explain it' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: 'Quiz me' }).click();
  await expect(group.getByRole('button', { name: 'Quiz me' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    group.getByRole('button', { name: 'Explain it' }),
  ).toHaveAttribute('aria-pressed', 'false');
});

test('a reply streams in and names the tools it used', async ({ page }) => {
  await openDock(page);
  await page
    .getByLabel('Ask the tutor')
    .fill('Explain the somatic system to me.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();

  const conversation = page.getByLabel('Tutor conversation');
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  // The loop really called a tool; the student can see which one.
  await expect(conversation.getByText(/Used: /)).toBeVisible();
  await expect(page.getByText('You', { exact: true })).toBeVisible();
});

test('the conversation continues across messages in one thread', async ({
  page,
}) => {
  await openDock(page);
  await ask(page, 'First question about this topic.');
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  await ask(page, 'A second question about the same topic.');
  await expect(visibleMockReplies(page)).toHaveCount(2, { timeout: 15_000 });
});

test('switching topic starts a fresh conversation', async ({ page }) => {
  await openDock(page);
  await ask(page, 'A question on this topic.');
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });

  await gotoReady(page, '/c/psychology/u/1/t/1.2');
  await page.getByRole('button', { name: 'Ask the tutor' }).click();
  await expect(page.getByLabel('Tutor conversation')).toContainText(
    'Ask about Overview of the Nervous System. The tutor can use the topic notes and your practice questions.',
  );
});

test('Enter sends and Shift+Enter does not', async ({ page }) => {
  await openDock(page);
  const box = page.getByLabel('Ask the tutor');
  await box.click();
  await box.type('A question');
  await box.press('Shift+Enter');
  await box.type('with a newline');
  await expect(box).toHaveValue('A question\nwith a newline');

  await box.fill('Now send it');
  await box.press('Enter');
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
});

test('the send button stays disabled until there is something to send', async ({
  page,
}) => {
  await openDock(page);
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await expect(send).toBeDisabled();
  await page.getByLabel('Ask the tutor').fill('   ');
  await expect(send).toBeDisabled();
  await page.getByLabel('Ask the tutor').fill('Something real.');
  await expect(send).toBeEnabled();
});

test('no response ever contains a token', async ({ page }) => {
  const seen: string[] = [];
  page.on('response', async (response) => {
    if (!response.url().includes('/api/tutor')) return;
    seen.push(response.url());
    const body = await response.text().catch(() => '');
    expect(body, `leak in ${response.url()}`).not.toMatch(
      /accessToken|refreshToken|Bearer\s|eyJ[A-Za-z0-9_-]{10,}|AYC_TUTOR_SECRET/,
    );
  });

  await openDock(page);
  await ask(page, 'Please explain this topic.');
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  expect(seen.length).toBeGreaterThan(0);
});

test('the tutor hides its default provider detail and never names a secret', async ({
  page,
}) => {
  await openDock(page);
  await expect(page.getByText(/provider|Running on/)).toHaveCount(0);
  await expect(page.locator('dialog')).not.toContainText(/secret/i);
});

test('the tutor page has a course and topic picker with saved thread history', async ({
  page,
}) => {
  await gotoReady(page, '/tutor');
  await expect(
    page.getByRole('heading', { name: 'Tutor', level: 1 }),
  ).toBeVisible();
  const coursePicker = page.getByRole('combobox', {
    name: 'Course',
    exact: true,
  });
  const topicPicker = page.getByRole('combobox', {
    name: 'Topic',
    exact: true,
  });
  await expect(coursePicker).toBeVisible();
  await expect(topicPicker.locator('option')).not.toHaveCount(0);
  await expect(topicPicker.locator('optgroup')).toHaveCount(1);
  await page.getByLabel('Ask the tutor').fill('Explain this topic.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Your chats' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Explain this topic/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New chat' }).click();
  await page.getByLabel('Ask the tutor').fill('Explain this topic again.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByRole('button', { name: /Explain this topic/ }),
  ).toHaveCount(2);
});

test('the tutor dock has no serious or critical axe violations', async ({
  page,
}) => {
  await openDock(page);
  await page.getByLabel('Ask the tutor').fill('Explain this topic.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(visibleMockReplies(page)).toBeVisible({ timeout: 15_000 });
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = results.violations.filter((violation) =>
    ['serious', 'critical'].includes(violation.impact ?? ''),
  );
  expect(seriousOrCritical, JSON.stringify(seriousOrCritical)).toEqual([]);
});
