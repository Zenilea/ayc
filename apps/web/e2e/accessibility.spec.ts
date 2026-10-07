import { test } from '@playwright/test';
import {
  checkAccessibleStudyStates,
  expectAxeSummaryStates,
  accessibilityPages,
  runStaticAccessibilitySweep,
} from './accessibility-helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'accessibility@e2e.test' } });

test('desktop pages and saved study states pass WCAG 2 A and AA checks', async ({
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
