import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'search@e2e.test' } });

test('search indexes question stems and keeps the query in the header', async ({
  page,
}) => {
  const questions = JSON.parse(
    await readFile(
      path.join(
        process.cwd(),
        '../../packages/content/questions/biology/1.1.json',
      ),
      'utf8',
    ),
  ) as { kind: string; stem: string; topicId: string }[];
  const question = questions.find((item) => item.kind === 'mcq')!;
  await gotoReady(page, `/search?q=${encodeURIComponent(question.stem)}`);

  await expect(page.getByRole('searchbox')).toHaveValue(question.stem);
  const questionResults = page.getByRole('region', {
    name: 'Practice questions',
  });
  await expect(questionResults).toBeVisible();
  const questionLink = questionResults.getByRole('link').first();
  await expect(questionLink).toHaveAccessibleName(
    question.stem.split(/\r?\n/, 1)[0]!.trim(),
  );
  await expect(questionLink).toHaveAccessibleDescription(
    /^AP Biology, .+\. .+\./,
  );
  await expect(questionLink).toHaveAttribute(
    'href',
    `/c/biology/u/1/t/${question.topicId}`,
  );
});

test('broad search starts compact and can expand each result group', async ({
  page,
}) => {
  await gotoReady(page, '/search?q=enzyme');
  const lessons = page.getByRole('region', { name: 'Lessons' });
  const flashcards = page.getByRole('region', { name: 'Flashcards' });
  await expect(flashcards).toContainText('1 matching card');
  await expect(flashcards).not.toContainText('1 matching cards');
  await expect(lessons.getByRole('heading')).toContainText(/\(\d+\)/);
  const expand = lessons.getByRole('button', { name: /^Show all \d+$/ });
  await expect(expand).toBeVisible();

  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(2500);
  await expand.click();
  const collapse = lessons.getByRole('button', {
    name: 'Show fewer',
    exact: true,
  });
  await expect(collapse).toBeVisible();
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
});

test('text typed into the header search while the page is still loading is kept and submitted', async ({
  page,
}) => {
  // A slow runner, as in CI run 48908695030: React's batched Suspense reveal
  // ($RV, React 19 internals) fires late, and the app's scripts are held back so
  // the box is typed into before hydration. A header form swapped in by a
  // Suspense boundary would drop the text and search for `?q=`.
  await page.addInitScript(() => {
    let reveal: ((batch: unknown) => void) | undefined;
    Object.defineProperty(window, '$RV', {
      configurable: true,
      set(value: (batch: unknown) => void) {
        reveal = value;
      },
      get() {
        return (
          reveal && ((batch: unknown) => setTimeout(() => reveal!(batch), 1000))
        );
      },
    });
  });
  let release!: () => void;
  const scriptsHeld = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scriptsHeld;
    await route.continue();
  });
  await page.goto('/plan', { waitUntil: 'commit' });
  const searchbox = page.getByRole('searchbox', {
    name: 'Search courses and topics',
  });
  await searchbox.fill('Interaction of Heredity and Environment');
  release();
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
  // Every streamed Suspense boundary has been revealed.
  await page.waitForFunction(
    () => document.querySelectorAll('div[hidden][id^="S:"]').length === 0,
  );
  await expect(searchbox).toHaveValue(
    'Interaction of Heredity and Environment',
  );
  await page.getByRole('button', { name: 'Go' }).click();
  await expect(page).toHaveURL(
    /\/search\?q=Interaction\+of\+Heredity\+and\+Environment$/,
  );
  await expect(searchbox).toHaveValue(
    'Interaction of Heredity and Environment',
  );
  await expect(
    page.getByRole('region', { name: 'Topics' }).getByRole('link', {
      name: 'Interaction of Heredity and Environment',
      exact: true,
    }),
  ).toBeVisible();
});

test('text typed into the header search while the next page loads is kept', async ({
  page,
}) => {
  await gotoReady(page, '/plan');
  // Hold the client navigation's server-component request so the next page is
  // still loading while the student types.
  let release!: () => void;
  const rscHeld = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  await page.route('**/review**', async (route) => {
    if (route.request().headers()['rsc'] === '1') {
      held = true;
      await rscHeld;
    }
    await route.continue();
  });
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Review', exact: true })
    .click();
  await expect.poll(() => held).toBe(true);
  const searchbox = page.getByRole('searchbox', {
    name: 'Search courses and topics',
  });
  await searchbox.fill('enzyme');
  release();
  await expect(page).toHaveURL(/\/review$/);
  await expect(
    page.getByRole('heading', { name: 'Review', exact: true }),
  ).toBeVisible();
  await expect(searchbox).toHaveValue('enzyme');
});
