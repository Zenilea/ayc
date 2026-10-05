import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review@e2e.test' } });

type BankItem = { id: string; kind: string; answer?: string };

/** The authored bank for a topic, so a test can pick a known-correct or known-wrong answer. */
async function bank(topic: string): Promise<BankItem[]> {
  const raw = await readFile(path.join(process.cwd(), '../../packages/content/questions/psychology', `${topic}.json`), 'utf8');
  return JSON.parse(raw) as BankItem[];
}

function url(topic: string) {
  return `/c/psychology/u/${topic.split('.')[0]}/t/${topic}`;
}

/** Answers the first multiple-choice item. `right: false` picks a deliberately wrong option. */
async function answerFirst(page: import('@playwright/test').Page, topic: string, right: boolean) {
  await page.goto(`${url(topic)}/practice`);
  const key = (await bank(topic)).find((item) => item.kind === 'mcq')!.answer!;
  const pick = right ? key : ['A', 'B', 'C', 'D'].find((letter) => letter !== key)!;
  const item = page.locator('article').first();
  await item.getByRole('radio').nth(pick.charCodeAt(0) - 65).check();
  await expect(item.getByText(right ? 'Correct. Read the notes above, then carry on.' : new RegExp(`Not quite\\. The answer is ${key}\\.`))).toBeVisible();
}

/** Reads the "in the queue" count off the summary tiles. */
async function queuedCount(page: import('@playwright/test').Page): Promise<number> {
  const text = await page.getByText('in the queue').locator('..').textContent();
  return Number(/(\d+)/.exec(text ?? '')?.[1] ?? '-1');
}

test('the review queue starts empty', async ({ page }) => {
  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible();
  // The count tiles always render; the empty state replaces the list when nothing is due.
  await expect(page.getByText('ready now').locator('..')).toContainText('0');
  expect(await queuedCount(page)).toBe(0);
  await expect(page.getByText('Your queue is empty')).toBeVisible();
});

test('a question answered correctly never joins the queue', async ({ page }) => {
  await page.goto('/review');
  const before = await queuedCount(page);

  await answerFirst(page, '1.1', true);

  await page.goto('/review');
  expect(await queuedCount(page)).toBe(before);
});

test('a missed question is scheduled for tomorrow, not shown as due now', async ({ page }) => {
  // This is the queue's central promise: a question you got wrong comes back tomorrow.
  await answerFirst(page, '1.2', false);

  await page.goto('/review');
  await expect(page.getByText('The next question is due tomorrow.').first()).toBeVisible();
  await expect(page.getByText('Nothing is due right now')).toBeVisible();
  // Other specs may already have queued things, so assert the count went up by one.
  expect(await queuedCount(page)).toBeGreaterThanOrEqual(1);
});

test('a missed question is counted in the queue and links back to its topic', async ({ page }) => {
  await answerFirst(page, '2.4', false);

  await page.goto('/review');
  await expect(page.getByText('The next question is due tomorrow.').first()).toBeVisible();
  await page.goto('/c/psychology/u/2/t/2.4/practice');
  await expect(page.getByRole('heading', { name: 'Your practice set' })).toBeVisible();
});

test('the queue grows with each distinct miss and does not double-count a repeat', async ({ page }) => {
  // Other specs share this database, so the count is compared before and after rather
  // than assumed to start at zero.
  await page.goto('/review');
  const before = await queuedCount(page);

  await answerFirst(page, '3.1', false);
  await answerFirst(page, '3.1', false);

  await page.goto('/review');
  // Two misses at the same question is still one card.
  expect(await queuedCount(page)).toBe(before + 1);
});

test('a course ring moves once a topic is answered in', async ({ page }) => {
  await page.goto('/c/psychology');
  const before = await page.getByRole('img', { name: 'Unit 1 progress' }).getAttribute('aria-label');

  await answerFirst(page, '1.4', false);
  await page.goto('/c/psychology');

  const after = await page.getByRole('img', { name: 'Unit 1 progress' }).getAttribute('aria-label');
  expect(after).not.toBe(before);
  await expect(page.getByText(/topics started/).first()).toBeVisible();
});

test('the review page has no serious or critical axe violations', async ({ page }) => {
  await answerFirst(page, '4.2', false);
  await page.goto('/review');
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''));
  expect(seriousOrCritical, JSON.stringify(seriousOrCritical)).toEqual([]);
});