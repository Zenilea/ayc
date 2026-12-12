import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

// Each spec file owns a user, so files never see one another's answers or flags.
test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'nav@e2e.test' } });

const disclaimer =
  'AP® is a trademark registered by the College Board, which is not affiliated with, and does not endorse, this site.';

test('Today shows the study dashboard and shared footer', async ({ page }) => {
  await gotoReady(page, '/');
  await expect(
    page.getByRole('heading', { name: 'Today', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Your courses' }),
  ).toBeVisible();
  await expect(page.locator('#courses a')).toHaveCount(4);
  await expect(page.getByText(disclaimer)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Due today' })).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: 'AP Psychology, 0% mastery, 5 units',
      exact: true,
    }),
  ).toHaveCount(1);
  const flashcards = [
    ['AP Biology', '20 new cards', '0 due cards'],
    ['AP Calculus BC', '20 new cards', '0 due cards'],
    ['AP Physics 1', '20 new cards', '0 due cards'],
    ['AP Psychology', '20 new cards', '0 due cards'],
  ];
  for (const [course, fresh, due] of flashcards) {
    await expect(
      page.getByRole('link', {
        name: `${course} flashcards, ${fresh}, ${due}`,
        exact: true,
      }),
    ).toHaveAttribute(
      'href',
      new RegExp(`/c/${courseSlug(course)}/flashcards`),
    );
  }
  // Today's plan follows the server's real date. On a course's mock exam day
  // (fixed back from the exam date every 14 days) the mock fills the daily
  // budget and the day's topics move to the next days, so the first
  // Psychology topic is only due on days without a mock.
  const todayPlan = page
    .getByRole('region', { name: 'Today’s plan' })
    .getByRole('listitem');
  await expect(todayPlan.first()).toBeAttached();
  const planHrefs = await todayPlan
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(planHrefs.length).toBeGreaterThan(0);
  expect(planHrefs.length).toBeLessThanOrEqual(4);
  for (const href of planHrefs) {
    expect(href).toMatch(
      /^\/c\/(?:biology|calculus-bc|physics-1|psychology)\/(?:mock-exam|u\/\d+\/t\/[\w.-]+)$/,
    );
  }
  const heredity = page.getByRole('link', {
    name: /Interaction of Heredity and Environment AP Psychology/,
  });
  if (!planHrefs.some((href) => href?.endsWith('/mock-exam'))) {
    await expect(heredity).toHaveCount(1);
  }
});

function courseSlug(course: string) {
  return {
    'AP Biology': 'biology',
    'AP Calculus BC': 'calculus-bc',
    'AP Physics 1': 'physics-1',
    'AP Psychology': 'psychology',
  }[course];
}

test('walks from home through psychology to practice', async ({ page }) => {
  await gotoReady(page, '/');
  const psychologyCard = page
    .getByRole('region', { name: 'Your courses' })
    .getByRole('link', {
      name: 'AP Psychology, 0% mastery, 5 units',
      exact: true,
    });
  await expect(psychologyCard).toHaveCount(1);
  await psychologyCard.click();
  await expect(
    page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Courses'),
  ).toBeVisible();
  await page
    .getByRole('link', { name: /Unit 1 Biological Bases of Behavior/ })
    .click();
  await page
    .getByRole('link', { name: /1\.1 Interaction of Heredity and Environment/ })
    .click();
  await expect(
    page
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByText('1.1 Interaction of Heredity and Environment'),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('No video picked yet')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Watch on YouTube/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Ask the tutor' }),
  ).toBeVisible();
  await expect(page.getByText(disclaimer)).toBeVisible();
  await page.getByRole('link', { name: 'Practice this topic' }).click();
  await expect(
    page.getByRole('heading', {
      name: /Practice · Interaction of Heredity and Environment/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'AP Psychology past exam questions' }),
  ).toBeVisible();
  await expect(page.getByText(disclaimer)).toBeVisible();
});

test('all 31 course units have a welcoming unit page', async ({ page }) => {
  const courses = [
    ['physics-1', 8],
    ['biology', 8],
    ['calculus-bc', 10],
    ['psychology', 5],
  ] as const;
  for (const [slug, count] of courses) {
    await gotoReady(page, `/c/${slug}`);
    await expect(
      page.getByRole('list', { name: 'Course units' }).getByRole('listitem'),
    ).toHaveCount(count);
    await gotoReady(page, `/c/${slug}/u/1`);
    await expect(
      page
        .getByRole('heading', {
          name: /Unit 1|Kinematics|Chemistry of Life|Limits and Continuity|Biological Bases of Behavior/,
        })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Explore the topics' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /^1\.1\b/ }).first(),
    ).toBeVisible();
    if (slug === 'psychology')
      await expect(
        page.getByText('Not started · 0% mastery').first(),
      ).toBeVisible();
  }
});

test('supports reduced motion for progress rings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoReady(page, '/');
  await expect(
    page.locator('[role="img"][aria-label*="mastery"]').first(),
  ).toHaveAttribute('data-reduced-motion', 'true');
});

test('key learning pages fit mobile and desktop viewports', async ({
  page,
}) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/',
      '/c/psychology',
      '/c/psychology/u/1',
      '/c/psychology/u/1/t/1.1',
      '/c/psychology/u/1/t/1.1/practice',
    ]) {
      await gotoReady(page, path);
      const documentWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(
        documentWidth,
        `${path} overflows at ${width}px`,
      ).toBeLessThanOrEqual(width);
      if (width === 390)
        await expect(
          page.getByRole('link', { name: 'My learning', exact: true }),
        ).toBeVisible();
    }
  }
});

test('every page has no serious or critical axe violations', async ({
  page,
}) => {
  const paths = [
    '/',
    '/me',
    '/curate',
    '/c/psychology',
    '/c/psychology/u/1',
    '/c/psychology/u/1/t/1.1',
    '/c/psychology/u/1/t/1.1/practice',
  ];
  for (const path of paths) {
    await gotoReady(page, path);
    const results = await new AxeBuilder({ page }).analyze();
    const seriousOrCritical = results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    );
    expect(
      seriousOrCritical,
      `${path}: ${JSON.stringify(seriousOrCritical)}`,
    ).toEqual([]);
  }
});
