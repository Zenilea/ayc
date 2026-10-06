import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gotoReady, saveAfter } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'layouts@e2e.test' } });

test('unit test and course challenge URLs open their launchers cold', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/mock-exam?kind=unit&unit=1');
  await expect(
    page.getByRole('heading', { name: 'Unit 1 test' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start unit test' }),
  ).toBeVisible();

  await gotoReady(page, '/c/biology/mock-exam?kind=challenge');
  await expect(
    page.getByRole('heading', { name: 'Biology course challenge' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Start course challenge' }),
  ).toBeVisible();
});

test('biology 1.1 has a lesson and a concealed worked solution', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/u/1/t/1.1');
  const objectives = page.getByRole('heading', { name: 'What you’ll learn' });
  await expect(page.getByRole('heading', { name: 'Lesson' })).toBeVisible();
  await expect(objectives).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Worked example' }),
  ).toBeVisible();
  const practice = page.getByRole('link', { name: 'Practice this topic' });
  await expect(practice).toBeVisible();
  const positions = await Promise.all(
    [objectives, page.getByRole('heading', { name: 'Lesson' }), practice].map(
      async (element) => (await element.boundingBox())!.y,
    ),
  );
  expect(positions[0]).toBeLessThan(positions[1]!);
  expect(positions[1]).toBeLessThan(positions[2]!);
  expect(positions[2]).toBeLessThan(1000);
  const flashcards = page.getByRole('link', { name: /Flashcards \(/ });
  const practiceBox = (await practice.boundingBox())!;
  const flashcardBox = (await flashcards.boundingBox())!;
  expect(Math.abs(practiceBox.y - flashcardBox.y)).toBeLessThan(20);
  await expect(
    page.locator('details').filter({ has: page.locator('#key-ideas-heading') }),
  ).not.toHaveAttribute('open', '');
  const solutionParagraphs = page.locator('details').locator('p');
  await expect(solutionParagraphs.first()).toBeHidden();
  await page.getByText('Show solution').click();
  await expect(solutionParagraphs.first()).toBeVisible();
});

test('Physics 1 topic 3.3 shows solution paragraphs without mobile overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, '/c/physics-1/u/3/t/3.3');
  await expect(page.getByRole('heading', { name: 'Lesson' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Worked example' }),
  ).toBeVisible();
  await page.getByText('Show solution').click();

  const solutionParagraphs = page.locator('details').locator('p');
  await expect(solutionParagraphs).toHaveCount(2);
  await expect(solutionParagraphs.nth(0)).toBeVisible();
  await expect(solutionParagraphs.nth(1)).toBeVisible();
  const documentWidth = await page.evaluate(
    () => document.documentElement.scrollWidth,
  );
  expect(documentWidth).toBeLessThanOrEqual(390);
});

test('unknown pages use the branded recovery page', async ({ page }) => {
  await gotoReady(page, '/this-page-does-not-exist');
  await expect(
    page.getByRole('heading', { name: 'We couldn’t find that page' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Today' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('mobile header fits navigation and a usable search into two rows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, '/');
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }),
  ).toBeVisible();
  const rowCount = await page
    .locator('header > div > *')
    .evaluateAll((items) => {
      const tops = items.map((item) =>
        Math.round(item.getBoundingClientRect().top),
      );
      return new Set(tops).size;
    });
  expect(rowCount).toBe(2);
  const search = page.getByRole('searchbox', {
    name: 'Search courses and topics',
  });
  expect((await search.boundingBox())?.width).toBeGreaterThanOrEqual(200);
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.getByRole('link', { name: 'Tutor' })).toBeVisible();
  await expect(
    navigation.getByRole('link', { name: 'Me', exact: true }),
  ).toBeVisible();
});

test('mastering a topic raises the course card mastery ring', async ({
  page,
}) => {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/biology/1.1.json',
    ),
    'utf8',
  );
  const questions = (
    JSON.parse(raw) as {
      kind: string;
      stem: string;
      answer?: string;
      options?: { key: string }[];
    }[]
  ).filter(
    (
      item,
    ): item is typeof item & { answer: string; options: { key: string }[] } =>
      item.kind === 'mcq' && Boolean(item.answer && item.options),
  );
  if (questions.length === 0)
    throw new Error('Biology 1.1 needs keyed MCQs for the mastery test.');

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const practiceSet = page.getByRole('region', { name: 'Your practice set' });
  for (const [index, question] of questions.entries()) {
    await expect(
      practiceSet.getByText(`Question ${index + 1} of 10`, { exact: true }),
    ).toBeVisible();
    const article = practiceSet
      .getByRole('region', { name: 'Multiple choice' })
      .locator('article');
    expect(
      question.options.some((option) => option.key === question.answer),
    ).toBe(true);
    await saveAfter(page, () =>
      article
        .locator(`input[type="radio"][value="${question.answer}"]`)
        .check(),
    );
    await expect(
      article.getByText('Your answer · Correct answer', { exact: true }),
    ).toBeVisible();
    if (index < questions.length - 1)
      await practiceSet
        .getByRole('button', { name: 'Next', exact: true })
        .click();
  }
  await gotoReady(page, '/');
  await expect(
    page.getByRole('img', { name: /AP Biology mastery: [1-9]\d*%/ }),
  ).toBeVisible();
});

test('Home and the course page show the same mastery percentage', async ({
  page,
}) => {
  await gotoReady(page, '/');
  const courseCard = page
    .getByRole('link', { name: /^AP Biology, \d+% mastery/ })
    .first();
  const homeLabel = await courseCard.getAttribute('aria-label');
  const homeMastery = /, (\d+)% mastery/.exec(homeLabel ?? '')?.[1];
  expect(homeMastery).toBeDefined();

  await gotoReady(page, '/c/biology');
  await expect(
    page.getByText(new RegExp(`\\b${homeMastery}% mastery\\b`)).first(),
  ).toBeVisible();
});

test.describe('Continue card', () => {
  test.use({
    extraHTTPHeaders: { 'x-ayc-dev-user': 'continue-plan@e2e.test' },
  });

  test('names one course and matches the first item in today’s plan', async ({
    page,
  }) => {
    await gotoReady(page, '/');
    const continueCard = page.getByRole('region', {
      name: 'Continue where you left off',
    });
    const suggestion = (
      await continueCard.locator('p').first().textContent()
    )?.trim();
    expect(suggestion).toBeTruthy();
    const firstPlanItem = page
      .getByRole('region', { name: 'Today’s plan' })
      .getByRole('listitem')
      .first();
    await expect(firstPlanItem).toContainText(suggestion!);
    await expect(continueCard).toContainText(
      /AP (Biology|Physics 1|Calculus BC|Psychology)/,
    );
  });
});
