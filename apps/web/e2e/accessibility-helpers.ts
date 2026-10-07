import { mkdir, readFile, writeFile } from 'node:fs/promises';
import pathModule from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import type { AxeSummary } from '../src/lib/axe-summary';
import { gotoReady, saveAfter } from './helpers';

const WCAG_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

const courseSlugs = ['physics-1', 'biology', 'calculus-bc', 'psychology'];
const courseSweepPages = courseSlugs.flatMap((course) => [
  `/c/${course}`,
  `/c/${course}/u/1`,
  `/c/${course}/u/1/t/1.1`,
  `/c/${course}/u/1/t/1.1/practice`,
  `/c/${course}/mock-exam`,
]);

export const accessibilityPages = [
  '/',
  ...courseSweepPages,
  '/c/biology/u/1/t/1.1/flashcards',
  '/c/biology/flashcards',
  '/c/biology/mock-exam?kind=unit&unit=1',
  '/me',
  '/me/mistakes',
  '/plan',
  '/search?q=cell',
  '/review',
  '/tutor',
  '/curate',
  '/not-a-real-page',
] as const;

async function auditPage(
  page: Page,
  project: string,
  state: string,
): Promise<AxeSummary> {
  const youtubeFrames = page.locator('iframe[src*="youtube"]');
  const youtubeFrameCount = await youtubeFrames.count();
  for (let index = 0; index < youtubeFrameCount; index++) {
    await expect(youtubeFrames.nth(index)).toHaveAttribute('title', /\S/);
  }
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .exclude('iframe[src*="youtube"]')
    .analyze();
  const violations = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => ({
      ruleId: violation.id,
      impact: violation.impact ?? 'unknown',
      target: node.target.join(', '),
      help: oneLine(violation.help),
    })),
  );
  const summary = {
    project,
    state,
    violationCount: results.violations.length,
    violations,
  };
  if (violations.length === 0) {
    console.info(
      `axe: ${project} | ${state}: passed (0 violations, ${results.passes.length} passing rules)`,
    );
  } else {
    for (const violation of violations) {
      console.error(
        `axe: ${violation.ruleId} | ${violation.impact} | ${project} | ${state} | ${violation.target} | ${violation.help}`,
      );
    }
  }
  return summary;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export async function expectAccessible(
  page: Page,
  testInfo: TestInfo,
  state: string,
) {
  const project = testInfo.project.name;
  const summary = await auditPage(page, project, state);
  await recordSummary(summary, testInfo);
  expect(summary.violations, `${project} ${state}: see axe output`).toEqual([]);
}

export async function runStaticAccessibilitySweep(
  page: Page,
  testInfo: TestInfo,
) {
  const project = testInfo.project.name;
  const summaries: AxeSummary[] = [];
  await clearTestSummary(testInfo);
  for (const path of accessibilityPages) {
    await gotoReady(page, path);
    const summary = await auditPage(page, project, path);
    summaries.push(summary);
    await recordSummary(summary, testInfo);
  }
  expect(
    summaries.flatMap((summary) => summary.violations),
    'Static accessibility sweep found violations; see axe output and test-results/axe-summary.json',
  ).toEqual([]);
}

export async function expectAxeSummaryStates(
  testInfo: TestInfo,
  states: string[],
) {
  const project = testInfo.project.name;
  const summaries = await readSummary(summaryPath(testInfo));
  const savedStates = summaries
    .filter((summary) => summary.project === project)
    .map((summary) => summary.state);
  expect(savedStates).toEqual(expect.arrayContaining(states));
}

async function recordSummary(summary: AxeSummary, testInfo: TestInfo) {
  const path = summaryPath(testInfo);
  const existing = await readSummary(path);
  const combined = existing.filter(
    (item) => item.project !== summary.project || item.state !== summary.state,
  );
  combined.push(summary);
  await mkdir(pathModule.dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(combined, null, 2)}\n`);
}

async function clearTestSummary(testInfo: TestInfo) {
  const path = summaryPath(testInfo);
  await mkdir(pathModule.dirname(path), { recursive: true });
  await writeFile(path, '[]\n');
}

function summaryPath(testInfo: TestInfo) {
  const project = encodeURIComponent(testInfo.project.name);
  const testId = encodeURIComponent(testInfo.testId);
  return pathModule.join(
    process.cwd(),
    'test-results',
    'axe-summaries',
    project,
    `${testId}.json`,
  );
}

export async function checkAccessibleStudyStates(
  page: Page,
  testInfo: TestInfo,
) {
  await gotoReady(page, '/c/biology/mock-exam');
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/mock-exams') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Start half-length exam' }).click();
  expect((await created).status()).toBe(201);
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await expectAccessible(page, testInfo, 'mock exam in progress');

  await gotoReady(page, '/me/mistakes');
  await expect(page.getByText('No mistakes to revisit.')).toBeVisible();
  await expectAccessible(page, testInfo, 'mistakes empty state');

  await gotoReady(page, '/c/biology/u/1/t/1.1/practice');
  const question = page
    .getByRole('region', { name: 'Multiple choice' })
    .getByRole('article')
    .first();
  const option = question.locator('input[type="radio"]').first();
  const storedKey = await option.getAttribute('value');
  expect(storedKey).toBeTruthy();
  await saveAfter(page, () => option.check());
  await expect(question.locator('fieldset p')).not.toHaveCount(0);
  await expectAccessible(page, testInfo, 'practice answer revealed');

  await gotoReady(page, '/c/psychology/u/1/t/1.1/practice');
  await page.getByText('Practice options', { exact: true }).click();
  await expectAccessible(page, testInfo, 'practice options open');
  await page.getByRole('checkbox', { name: 'All questions' }).check();
  const frq = page
    .locator('article')
    .filter({ has: page.locator('textarea') })
    .first();
  await frq
    .locator('textarea')
    .fill('Memory encoding stores information so it can be retrieved later.');
  await saveAfter(page, () =>
    frq.getByRole('button', { name: 'Check my answer' }).click(),
  );
  await saveAfter(
    page,
    () => frq.getByRole('button', { name: 'Grade my answer' }).click(),
    { urlPattern: /\/api\/frq-grades$/ },
  );
  await expect(frq.getByRole('heading', { name: 'AI grade' })).toBeVisible();
  await expectAccessible(page, testInfo, 'graded free-response answer');

  await gotoReady(page, '/c/biology/mock-exam');
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  await page.getByRole('button', { name: 'Submit Section I' }).click();
  const sectionOne = page.getByRole('dialog', { name: 'Submit Section I?' });
  await expect(sectionOne).toBeVisible();
  await expectAccessible(page, testInfo, 'submit Section I dialog');
  await saveAfter(
    page,
    () =>
      sectionOne
        .getByRole('button', { name: 'Continue to Section II' })
        .click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  const sectionTwo = page.getByRole('dialog', { name: 'Submit Section II?' });
  await saveAfter(
    page,
    () => sectionTwo.getByRole('button', { name: 'Submit exam' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expectAccessible(page, testInfo, 'submitted mock exam report');
  await expect(page).toHaveURL(/\/c\/biology\/mock-exam\/[^/?]+$/);
  const reportUrl = new URL(page.url()).pathname;
  await gotoReady(page, reportUrl);
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expectAccessible(page, testInfo, 'mock exam report by URL');
}

async function readSummary(path: string): Promise<AxeSummary[]> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as AxeSummary[];
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return [];
    throw error;
  }
}
