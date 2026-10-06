import { test } from '@playwright/test';
import {
  checkAccessibleStudyStates,
  runStaticAccessibilitySweep,
} from './accessibility-helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'accessibility@e2e.test' } });

test('desktop pages and saved study states pass WCAG 2 A and AA checks', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await runStaticAccessibilitySweep(page);
  await checkAccessibleStudyStates(page);
});
