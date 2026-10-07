import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  expectMcqFeedback,
  gotoReady,
  reloadReady,
  saveAfter,
} from './helpers';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'practice@e2e.test' } });

type BankItem = {
  id: string;
  kind: string;
  answer?: string;
  options?: { key: string; rationale: string }[];
  rubric?: { criterion: string }[];
};

/** The authored bank for a topic, read from disk so tests assert against the real key. */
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

// The dev server keeps one in-memory database for the whole run, so a topic already
// answered by an earlier test starts out answered. Giving each test its own topic
// keeps them independent without adding a reset endpoint to the app.
function url(topic: string) {
  return `/c/psychology/u/${topic.split('.')[0]}/t/${topic}/practice`;
}

async function openPractice(
  page: import('@playwright/test').Page,
  topic: string,
) {
  await gotoReady(page, url(topic));
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  console.info(
    'fresh practice page height',
    await page.evaluate(() => ({
      viewport: window.innerWidth,
      height: document.documentElement.scrollHeight,
    })),
  );
}

test('a practice page renders every item in the authored bank', async ({
  page,
}) => {
  const items = await bank('1.1');
  const mcqCount = items.filter((item) => item.kind === 'mcq').length;
  const frqCount = items.filter((item) => item.kind === 'frq').length;
  const totalCount = items.length;
  await openPractice(page, '1.1');
  await expect(
    page.getByRole('heading', { name: 'Your practice set' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Multiple choice' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: `${totalCount} questions` }),
  ).toBeVisible();
  await expect(page.locator('input[type="radio"]')).toHaveCount(4);
  await expect(
    page.locator('textarea[placeholder="Write your working here."]'),
  ).toHaveCount(0);
  await expect(page.getByText(`Question 1 of ${totalCount}`)).toBeVisible();
  await expect(page.getByText('0 answered')).toBeVisible();
  const keyboardHint = page.getByText(
    'Choose an answer with 1-4 or A-D, then press Enter.',
    { exact: true },
  );
  await expect(keyboardHint).toHaveCount(1);
  await expect(keyboardHint).toBeVisible();

  await page.getByText('Practice options', { exact: true }).click();
  const shortcutToggle = page.getByLabel('Keyboard answer shortcuts');
  await expect(shortcutToggle).toHaveCount(1);
  await expect(shortcutToggle).toBeVisible();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const practiceSet = page.getByRole('region', { name: 'Your practice set' });
  const mcq = practiceSet.getByRole('region', { name: 'Multiple choice' });
  const frq = practiceSet.getByRole('region', { name: 'Free response' });
  await expect(
    mcq.getByRole('heading', { name: 'Multiple choice' }),
  ).toBeVisible();
  await expect(
    frq.getByRole('heading', { name: 'Free response' }),
  ).toBeVisible();
  await expect(mcq.locator('article')).toHaveCount(mcqCount);
  await expect(frq.locator('article')).toHaveCount(frqCount);
});

test('no key, rationale or rubric is in the page before answering, and the rationale appears after', async ({
  page,
}) => {
  const topic = '5.1';
  const items = await bank(topic);
  const mcq = items.find((item) => item.kind === 'mcq')!;
  const keyed = mcq.options!.find(
    (option) => option.key === mcq.answer,
  )!.rationale;
  const criterion = items.find((item) => item.kind === 'frq')!.rubric![0]!
    .criterion;

  // The server-rendered HTML carries the RSC payload, so one text fetch covers both.
  const before = await (await page.request.get(url(topic))).text();
  expect(before).toContain('questions');
  expect(before).not.toContain(keyed);
  expect(before).not.toContain(criterion);
  expect(before).not.toContain('rationale');
  expect(before).not.toContain('rubric');

  await openPractice(page, topic);
  const firstItem = page.locator('article').first();
  await saveAfter(page, () =>
    firstItem.locator(`input[type="radio"][value="${mcq.answer}"]`).check(),
  );
  await expectMcqFeedback(firstItem, mcq.answer!, mcq.answer!);
  await expect(firstItem.getByText(keyed)).toBeVisible();

  // Once answered, a reload may show that question's reveal, and only that one.
  const after = await (await page.request.get(url(topic))).text();
  expect(after).toContain(keyed);
  expect(after).not.toContain(criterion);
});

test('picking a wrong answer reveals the key and offers every rationale', async ({
  page,
}) => {
  await openPractice(page, '1.2');
  const firstItem = page.locator('article').first();
  await expect(firstItem.getByText('Report a problem')).toBeVisible();

  // Take the key from the bank rather than hardcoding it, so a change to the
  // authored answer fails this test instead of quietly checking the wrong letter.
  const key = (await bank('1.2')).find((item) => item.kind === 'mcq')!.answer!;
  expect(['A', 'B', 'C', 'D']).toContain(key);
  const wrongKey = ['A', 'B', 'C', 'D'].find((letter) => letter !== key)!;

  await saveAfter(page, () =>
    firstItem.locator(`input[type="radio"][value="${wrongKey}"]`).check(),
  );
  await expectMcqFeedback(firstItem, wrongKey, key);
  await expect(
    firstItem.getByRole('button', { name: 'Show all explanations' }),
  ).toBeVisible();
  await expect(firstItem.locator('fieldset p')).toHaveCount(2);
  await firstItem
    .getByRole('button', { name: 'Show all explanations' })
    .click();
  await expect(firstItem.locator('fieldset p')).toHaveCount(4);
  await expect(page.getByText('1 answered')).toBeVisible();
});

test('an answer persists across a reload with its own choice and rationale', async ({
  page,
}) => {
  await openPractice(page, '1.3');
  const firstItem = page.locator('article').first();
  await saveAfter(page, () =>
    firstItem.locator('input[type="radio"][value="A"]').check(),
  );
  const savedKey = await firstItem
    .locator('input:checked')
    .getAttribute('value');
  expect(savedKey).toBeTruthy();
  const answerKey = (await bank('1.3')).find(
    (item) => item.kind === 'mcq',
  )!.answer!;
  await expectMcqFeedback(firstItem, savedKey!, answerKey);

  await reloadReady(page);
  await expect(page.getByText('1 answered')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute(
    'aria-valuenow',
    '1',
  );
  // The restored item keeps its own pick, stays locked, and still shows why.
  await expect(
    firstItem.locator(`input[type="radio"][value="${savedKey}"]`),
  ).toBeChecked();
  await expectMcqFeedback(firstItem, savedKey!, answerKey);
  await expect(firstItem.locator('fieldset p')).toHaveCount(2);
  await expect(firstItem.getByRole('radio').nth(1)).toBeDisabled();
});

test('a free-response answer can be checked against the rubric', async ({
  page,
}) => {
  await openPractice(page, '1.4');
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const freeResponse = page.getByRole('region', { name: 'Free response' });
  const frq = freeResponse.getByRole('article').first();
  const firstPartText = frq
    .getByRole('list')
    .first()
    .getByRole('listitem')
    .first()
    .locator('p')
    .first()
    .locator('span')
    .first();
  await expect(firstPartText).toContainText(/^\(a\)\s+\S/);
  await expect(
    frq.getByRole('button', { name: 'Check my answer' }),
  ).toBeDisabled();

  await frq
    .locator('textarea')
    .fill('The somatic nervous system controls voluntary muscle movement.');
  await expect(
    frq.getByRole('button', { name: 'Check my answer' }),
  ).toBeEnabled();
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Check my answer' }).click(),
  );
  await expect(
    frq.getByRole('heading', { name: 'What a full-credit answer shows' }),
  ).toBeVisible();
  await expect(frq.locator('li')).not.toHaveCount(0);
});

test('check later saves a free-response answer without revealing the rubric', async ({
  page,
}) => {
  await openPractice(page, '1.5');
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const frq = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await frq.locator('textarea').fill('A draft I want to come back to.');
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Save and check later' }).click(),
  );
  await expect(
    frq.getByText(
      'Saved. Come back when you want to compare it with the rubric.',
    ),
  ).toBeVisible();
  await expect(
    frq.getByRole('heading', { name: 'What a full-credit answer shows' }),
  ).toBeHidden();
});

test('a restored free-response answer comes back but stays un-revealed', async ({
  page,
}) => {
  await openPractice(page, '1.6');
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const frq = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  const draft = 'The somatic system drives voluntary muscle movement.';
  await frq.locator('textarea').fill(draft);
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Save and check later' }).click(),
  );

  await reloadReady(page);
  await page.getByText('Practice options', { exact: true }).click();
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const reloaded = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await expect(reloaded.locator('textarea')).toHaveValue(draft);
  await expect(
    reloaded.getByRole('heading', { name: 'What a full-credit answer shows' }),
  ).toBeHidden();
});

test('a student can report a question in place', async ({ page }) => {
  await openPractice(page, '2.1');
  const firstItem = page.locator('article').first();
  await firstItem.getByRole('button', { name: 'Report a problem' }).click();
  await firstItem
    .getByPlaceholder('What looks wrong with this question?')
    .fill('The keyed answer looks wrong to me.');
  await firstItem.getByRole('button', { name: 'Send report' }).click();
  await expect(firstItem.getByText('Reported. Thank you.')).toBeVisible();
  await expect(
    page.getByText('Thanks. You reported 1 question for review.'),
  ).toBeVisible();
});

test('a question report recovers from a network error', async ({ page }) => {
  await openPractice(page, '2.2');
  await expect(page.locator('main [data-hydrated="true"]')).toBeVisible();
  await page.route('**/api/flags', (route) => route.abort());
  const firstItem = page.locator('article').first();
  await firstItem.getByRole('button', { name: 'Report a problem' }).click();
  await firstItem
    .getByPlaceholder('What looks wrong with this question?')
    .fill('The explanation does not fit the answer.');
  await firstItem.getByRole('button', { name: 'Send report' }).click();
  await expect(
    firstItem.getByText(
      'Could not send the report. Check your connection and try again.',
    ),
  ).toBeVisible();

  await page.unroute('**/api/flags');
  await firstItem.getByRole('button', { name: 'Send report' }).click();
  await expect(firstItem.getByText('Reported. Thank you.')).toBeVisible();
});

test('the topic call to action reports progress once a question is answered', async ({
  page,
}) => {
  const topicUrl = '/c/psychology/u/2/t/2.4';
  await openPractice(page, '2.4');
  const firstItem = page.locator('article').first();
  const answerKey = (await bank('2.4')).find(
    (item) => item.kind === 'mcq',
  )!.answer!;
  await saveAfter(page, () =>
    firstItem.locator('input[type="radio"][value="A"]').check(),
  );
  await expectMcqFeedback(firstItem, 'A', answerKey);

  await gotoReady(page, topicUrl);
  await expect(
    page.getByRole('link', { name: /Keep practising/ }),
  ).toBeVisible();
  await expect(page.getByText('1 of 10 answered')).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: '1 of 10 questions answered' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Ready to try a few?' }),
  ).toHaveCount(0);
});

test('an untouched topic still invites the student to start', async ({
  page,
}) => {
  await gotoReady(page, '/c/psychology/u/3/t/3.1');
  await expect(page.getByText('Ready to try a few?')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Practice this topic/ }),
  ).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('a reported question reaches the curate page and can be marked handled', async ({
  page,
}) => {
  await openPractice(page, '3.2');
  const item = page.locator('article').first();
  await item.getByRole('button', { name: 'Report a problem' }).click();
  await item
    .getByPlaceholder('What looks wrong with this question?')
    .fill('The second option reads like it is also right.');
  await item.getByRole('button', { name: 'Send report' }).click();
  await expect(item.getByText('Reported. Thank you.')).toBeVisible();

  await gotoReady(page, '/curate');
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: /Reported questions/ }),
  });
  await expect(
    section.getByText('The second option reads like it is also right.'),
  ).toBeVisible();

  // The report is only actionable beside the item, so the stem is one click away.
  await section
    .getByRole('button', { name: 'Show the question' })
    .first()
    .click();
  await expect(section.getByText('(keyed)')).toBeVisible();

  await section.getByRole('button', { name: 'Mark handled' }).first().click();
  // Other specs leave their own reports, so assert on this one rather than on the
  // section emptying out.
  await expect(
    section.getByText('The second option reads like it is also right.'),
  ).toHaveCount(0);
});

test('the course page reports real progress instead of a hardcoded zero', async ({
  page,
}) => {
  const courseUrl = '/c/psychology';
  const firstMcq = (await bank('4.1')).find((item) => item.kind === 'mcq')!;
  const answerKey = firstMcq.answer!;
  await page.context().setExtraHTTPHeaders({
    'x-ayc-dev-user': `practice-progress-${randomUUID()}@e2e.test`,
  });
  await gotoReady(page, courseUrl);
  await expect(page.getByText('Start anywhere')).toBeVisible();

  await openPractice(page, '4.1');
  await saveAfter(page, () =>
    page
      .locator('article')
      .first()
      .locator(`input[type="radio"][value="${answerKey}"]`)
      .check(),
  );
  await gotoReady(page, courseUrl);

  await expect(page.getByText('1 of 35 topics started')).toBeVisible();

  await gotoReady(page, '/c/psychology/u/4');
  const topic = page.locator('a[href="/c/psychology/u/4/t/4.1"]');
  await expect(topic).toContainText(/[1-9][0-9]*% mastery/);
});

test('the learning overview lists started courses and keeps the rest reachable', async ({
  page,
}) => {
  await openPractice(page, '4.2');
  await saveAfter(page, () =>
    page
      .locator('article')
      .first()
      .locator('input[type="radio"][value="A"]')
      .check(),
  );

  await gotoReady(page, '/me');
  await expect(
    page.getByRole('heading', { name: 'My learning' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'By course', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('li').filter({ hasText: 'AP Psychology' }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: /AP Psychology/ }),
  ).toBeVisible();
  // Courses with nothing answered stay listed rather than vanishing.
  await expect(page.getByRole('link', { name: /AP Biology/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /AP Physics 1/ })).toBeVisible();
});

test('the home page offers a real place to resume instead of a promise', async ({
  page,
}) => {
  await openPractice(page, '4.3');
  await saveAfter(page, () =>
    page
      .locator('article')
      .first()
      .locator('input[type="radio"][value="A"]')
      .check(),
  );

  await gotoReady(page, '/');
  const resume = page.getByRole('region', {
    name: 'Continue where you left off',
  });
  await expect(
    resume.getByRole('link', { name: /Keep practising/ }),
  ).toBeVisible();
  await expect(
    resume.getByRole('link', { name: /Keep practising/ }),
  ).toHaveAttribute('href', '/c/psychology/u/4/t/4.3/practice');
  await expect(resume.getByText(/answered just now/)).toBeVisible();
  await expect(resume.getByText(/Next in your plan:/)).toBeVisible();
  await expect(resume.getByRole('link')).toHaveCount(2);
  await expect(
    page.getByText('Start anywhere; AYC will remember where you left off'),
  ).toHaveCount(0);
});

test('the practice page passes an accessibility audit', async ({ page }) => {
  await openPractice(page, '2.2');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
