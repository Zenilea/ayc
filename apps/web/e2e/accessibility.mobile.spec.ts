import { test } from '@playwright/test';
import {
  checkAccessibleStudyStates,
  runStaticAccessibilitySweep,
} from './accessibility-helpers';

test.use({
  extraHTTPHeaders: { 'x-ayc-dev-user': 'accessibility-mobile@e2e.test' },
});

test('Pixel 7 pages and saved study states pass WCAG 2 A and AA checks', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await runStaticAccessibilitySweep(page);
  await checkAccessibleStudyStates(page);
});
