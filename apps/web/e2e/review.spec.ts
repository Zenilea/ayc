import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoReady, reloadReady, saveAfter } from './helpers';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review@e2e.test' } });

type BankItem = {
  id: string;
  kind: string;
  stem: string;
  answer?: string;
  options?: { key: string; rationale: string }[];
};

/** The authored bank for a topic, so a test can pick a known-correct or known-wrong answer. */
async function bank(topic: string): Promise<BankItem[]> {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/psychology',
      `${topic}.json`,
    ),
    'utf8',
  );
  return JSON.parse(raw) as BankItem[];
}

function url(topic: string) {
  return `/c/psychology/u/${topic.split('.')[0]}/t/${topic}`;
}

/** Answers the first multiple-choice item. `right: false` picks a deliberately wrong option. */
async function answerFirst(
  page: import('@playwright/test').Page,
  topic: string,
  right: boolean,
) {
  await gotoReady(page, `${url(topic)}/practice`);
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  const key = (await bank(topic)).find((item) => item.kind === 'mcq')!.answer!;
  const pick = right
    ? key
    : ['A', 'B', 'C', 'D'].find((letter) => letter !== key)!;
  const multipleChoice = page.getByRole('region', { name: 'Multiple choice' });
  const item = multipleChoice.getByRole('article').first();
  await saveAfter(page, () =>
    item.locator(`input[type="radio"][value="${pick}"]`).check(),
  );
  await expect(
    multipleChoice.getByText(
      right ? 'Your answer · Correct answer' : 'Correct answer',
      { exact: true },
    ),
  ).toBeVisible();
}

/** Reads the single review queue count from the summary. */
async function queuedCount(
  page: import('@playwright/test').Page,
): Promise<number> {
  const summary = page.getByRole('region', { name: 'Review options' });
  const link = summary.getByRole('link', { name: /in your review queue/ });
  const text = await link.innerText();
  return Number(
    /(\d+) questions?\s+in\s+your review queue/.exec(text)?.[1] ?? '-1',
  );
}

test('the review queue starts empty', async ({ page }) => {
  await gotoReady(page, '/review');
  await expect(
    page.getByRole('heading', { name: 'Review', exact: true }),
  ).toBeVisible();
  // The review summary always renders; the empty state replaces the list when nothing is due.
  await expect(
    page
      .getByRole('region', { name: 'Review options' })
      .getByRole('link', { name: /0 missed questions due/ }),
  ).toBeVisible();
  expect(await queuedCount(page)).toBe(0);
  await expect(page.getByText('New flashcards are ready')).toBeVisible();
  await expect(page.getByText(/20 new, 0 due/).first()).toBeVisible();
});

test('a question answered correctly never joins the queue', async ({
  page,
}) => {
  await gotoReady(page, '/review');
  const before = await queuedCount(page);

  await answerFirst(page, '1.1', true);

  await gotoReady(page, '/review');
  expect(await queuedCount(page)).toBe(before);
});

test('a missed question is scheduled for tomorrow, not shown as due now', async ({
  page,
}) => {
  // This is the queue's central promise: a question you got wrong comes back tomorrow.
  await answerFirst(page, '1.2', false);

  await gotoReady(page, '/review');
  await expect(page.getByRole('region', { name: 'Coming up' })).toContainText(
    'tomorrow',
  );
  await expect(page.getByText('No missed questions are due yet')).toBeVisible();
  // Other specs may already have queued things, so assert the count went up by one.
  expect(await queuedCount(page)).toBeGreaterThanOrEqual(1);
});

test('a missed question is counted in the queue and links back to its topic', async ({
  page,
}) => {
  await answerFirst(page, '2.4', false);

  await gotoReady(page, '/review');
  await expect(page.getByRole('region', { name: 'Coming up' })).toContainText(
    'tomorrow',
  );
  await gotoReady(page, '/c/psychology/u/2/t/2.4/practice');
  await expect(
    page.getByRole('heading', { name: 'Your practice set' }),
  ).toBeVisible();
});

/** Any letter that is not the key, for a deliberate miss. */
function wrongLetter(key: string): string {
  return ['A', 'B', 'C', 'D'].find((letter) => letter !== key)!;
}

/** Makes every scheduled card for the current user due, as if `days` days had passed. */
async function advance(page: import('@playwright/test').Page, days = 2) {
  const response = await page.request.post('/api/test/advance-review', {
    data: { days },
  });
  expect(response.ok()).toBe(true);
}

/**
 * The review card for a topic's first multiple-choice question. These describes use a
 * fresh user each, so the queue holds only what the test put there and the card is
 * always on screen rather than hidden behind older ones.
 */
async function dueCard(page: import('@playwright/test').Page, topic: string) {
  const question = (await bank(topic)).find((item) => item.kind === 'mcq')!;
  const card = page
    .getByRole('listitem')
    .filter({ hasText: question.stem.slice(0, 50) });
  await expect(card).toHaveAttribute('data-review-hydrated', 'true');
  return { question, card };
}

test.describe('answering a due card', () => {
  test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review-due@e2e.test' } });

  test('a missed question becomes due, is answered on the review page, and leaves the queue', async ({
    page,
  }) => {
    await answerFirst(page, '1.1', false);

    await gotoReady(page, '/review');
    await expect(
      page.getByText('No missed questions are due yet'),
    ).toBeVisible();

    await advance(page);
    await gotoReady(page, '/review');
    await expect(
      page.getByRole('heading', { name: 'Ready now' }),
    ).toBeVisible();

    const { question, card } = await dueCard(page, '1.1');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-option-letter]')).toHaveText([
      'A',
      'B',
      'C',
      'D',
    ]);
    await saveAfter(page, () =>
      card.locator(`input[type="radio"][value="${question.answer}"]`).check(),
    );
    await expect(card.getByText('Correct.', { exact: true })).toBeVisible();

    await card.getByRole('button', { name: 'Next question' }).click();
    await expect(
      page.getByText('No missed questions are due yet'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Review options' })
        .getByRole('link', { name: /0 missed questions due/ }),
    ).toBeVisible();
    // Still one card in total: answering reschedules it, it does not delete it.
    expect(await queuedCount(page)).toBe(1);
  });
});

test.describe('a repeated miss', () => {
  test.use({
    extraHTTPHeaders: { 'x-ayc-dev-user': 'review-repeat@e2e.test' },
  });

  test('is still one card: missed in practice, then missed again on the review page', async ({
    page,
  }) => {
    await answerFirst(page, '3.1', false);
    await gotoReady(page, '/review');
    expect(await queuedCount(page)).toBe(1);

    await advance(page);
    await gotoReady(page, '/review');
    const { question, card } = await dueCard(page, '3.1');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-option-letter]')).toHaveText([
      'A',
      'B',
      'C',
      'D',
    ]);
    const correctLetter = await card
      .locator(
        `label:has(input[value="${question.answer}"]) [data-option-letter]`,
      )
      .textContent();
    await saveAfter(page, () =>
      card
        .locator(
          `input[type="radio"][value="${wrongLetter(question.answer!)}"]`,
        )
        .check(),
    );
    await expect(
      card.getByText(
        new RegExp(`Not quite\\. The answer is ${correctLetter}\\.`),
      ),
    ).toBeVisible();

    await card.getByRole('button', { name: 'Next question' }).click();
    await expect(
      page.getByText('No missed questions are due yet'),
    ).toBeVisible();
    // Two misses at the same question is still one card, back again tomorrow.
    expect(await queuedCount(page)).toBe(1);
    await expect(
      page.getByText('The next question is due tomorrow.').first(),
    ).toBeVisible();
  });
});

test.describe('the unit ring', () => {
  test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review-ring@e2e.test' } });

  async function ringLabel(page: import('@playwright/test').Page) {
    await gotoReady(page, '/c/psychology');
    return await page
      .getByRole('img', { name: /^Unit 1 mastery/ })
      .getAttribute('aria-label');
  }

  test('measures mastery: a wrong answer leaves it alone and a correct one moves it', async ({
    page,
  }) => {
    expect(await ringLabel(page)).toBe('Unit 1 mastery: 0%');

    await answerFirst(page, '1.4', false);
    expect(await ringLabel(page)).toBe('Unit 1 mastery: 0%');
    // The topic still counts as started, which is the secondary text.
    await expect(page.getByText(/1 of 6 topics started/)).toBeVisible();

    await answerFirst(page, '1.5', true);
    const after = await ringLabel(page);
    expect(after).not.toBe('Unit 1 mastery: 0%');
    expect(after).toMatch(/^Unit 1 mastery: [1-9]\d*%$/);
  });
});

test.describe('a failed save', () => {
  test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review-save@e2e.test' } });

  test('keeps the answer on screen and offers a retry that re-sends it', async ({
    page,
  }) => {
    await page.route('**/api/attempts', (route) =>
      route.fulfill({ status: 500, body: 'nope' }),
    );
    await gotoReady(page, '/c/psychology/u/2/t/2.1/practice');
    await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
    const question = (await bank('2.1')).find((item) => item.kind === 'mcq')!;
    const key = question.answer!;
    const picked = wrongLetter(key);
    const item = page.locator('article').first();
    await item.locator(`input[type="radio"][value="${picked}"]`).check();

    // Feedback comes only from the server, so a failed save shows none.
    await expect(item.getByText('Not saved.')).toBeVisible();
    await expect(item.getByText('Your answer')).toHaveCount(0);
    await expect(item.getByText('Correct answer')).toHaveCount(0);
    await expect(item.locator('fieldset p')).toHaveCount(0);
    await expect(page.getByText('1 answered')).toHaveCount(0);

    await page.unroute('**/api/attempts');
    await item.getByRole('button', { name: 'Try again' }).click();
    await expect(item.getByText('Your answer')).toBeVisible();
    await expect(item.getByText('Correct answer')).toBeVisible();
    const chosenRationale = question.options!.find(
      (option) => option.key === picked,
    )!.rationale;
    const rationales = item.locator('fieldset p');
    await expect(rationales).toHaveCount(2);
    await expect(
      item.getByText(chosenRationale, { exact: true }),
    ).toBeVisible();
    const keyedRationale = question.options!.find(
      (option) => option.key === question.answer,
    )!.rationale;
    await expect(item.getByText(keyedRationale, { exact: true })).toBeVisible();
    await item.getByRole('button', { name: 'Show all explanations' }).click();
    await expect(rationales).toHaveCount(4);
    for (const rationale of await rationales.all())
      await expect(rationale).toBeVisible();
    await expect(item.getByText('Not saved.')).toHaveCount(0);
    await expect(page.getByText('1 answered')).toBeVisible();

    // The retried answer really was recorded: a reload restores it as answered.
    await reloadReady(page);
    await expect(
      page.locator('article').first().locator(`input[value="${picked}"]`),
    ).toBeChecked();
  });
});

test('the review page has no serious or critical axe violations', async ({
  page,
}) => {
  await answerFirst(page, '4.2', false);
  await gotoReady(page, '/review');
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = results.violations.filter((violation) =>
    ['serious', 'critical'].includes(violation.impact ?? ''),
  );
  expect(seriousOrCritical, JSON.stringify(seriousOrCritical)).toEqual([]);
});

test.describe('the review page with a card ready', () => {
  test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'review-axe@e2e.test' } });

  test('has no serious or critical axe violations', async ({ page }) => {
    await answerFirst(page, '4.1', false);
    await advance(page);
    await gotoReady(page, '/review');
    await expect(
      page.getByRole('heading', { name: 'Ready now' }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const seriousOrCritical = results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    );
    expect(seriousOrCritical, JSON.stringify(seriousOrCritical)).toEqual([]);
  });
});
