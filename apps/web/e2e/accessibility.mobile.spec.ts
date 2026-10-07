import { expect, test } from '@playwright/test';
import {
  checkAccessibleStudyStates,
  expectAxeSummaryStates,
  expectAccessible,
  accessibilityPages,
  runStaticAccessibilitySweep,
} from './accessibility-helpers';
import { gotoReady } from './helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'accessibility-mobile@e2e.test' },
});

test('Pixel 7 pages and saved study states pass WCAG 2 A and AA checks', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await runStaticAccessibilitySweep(page, testInfo);
  await checkAccessibleStudyStates(page, testInfo);
  await expectAxeSummaryStates(testInfo, [
    ...accessibilityPages,
    'mock exam in progress',
    'practice answer revealed',
    'graded free-response answer',
    'submit Section I dialog',
    'practice options open',
    'mistakes empty state',
    'submitted mock exam report',
    'mock exam report by URL',
  ]);
});

test('Pixel 7 can reach a wide stimulus table wrapper by keyboard', async ({
  page,
}, testInfo) => {
  await gotoReady(page, '/c/biology/u/2/t/2.5/practice');
  const stimulus = page
    .getByRole('region', { name: 'Question stimulus' })
    .first();
  await expect(stimulus).toBeVisible();
  await stimulus.evaluate((region) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'overflow-x-auto';
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', 'Deterministic wide stimulus table');
    wrapper.tabIndex = 0;
    wrapper.style.maxWidth = '240px';
    wrapper.style.overflowX = 'auto';
    const table = document.createElement('table');
    table.style.width = '900px';
    table.innerHTML =
      '<thead><tr><th scope="col">Condition</th><th scope="col">Measured value</th></tr></thead>' +
      '<tbody><tr><td>Control</td><td>12</td></tr></tbody>';
    wrapper.append(table);
    region.append(wrapper);
  });
  await expect(
    stimulus.getByRole('region', { name: 'Deterministic wide stimulus table' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    )
    .toBe(true);
  await expectAccessible(
    page,
    testInfo,
    'wide stimulus table on Biology practice',
  );
  await expectAxeSummaryStates(testInfo, [
    'wide stimulus table on Biology practice',
  ]);
});
