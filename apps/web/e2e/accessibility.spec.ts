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
  await runStaticAccessibilitySweep(page, testInfo.project.name);
  await checkAccessibleStudyStates(page, testInfo.project.name);
  await expectAxeSummaryStates(testInfo.project.name, [
    ...accessibilityPages,
    'mock exam in progress',
    'practice answer revealed',
    'graded free-response answer',
    'submitted mock exam report',
  ]);
});
