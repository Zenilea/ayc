import { expect, type Page } from '@playwright/test';

/**
 * Runs an action that saves an answer and waits for the POST /api/attempts to come back 201.
 * Feedback renders only from this response, but navigating away still needs the save to have completed.
 */
export async function saveAfter(
  page: Page,
  action: () => Promise<unknown>,
  expected: { urlPattern?: RegExp; status?: number } = {},
) {
  const saved = page.waitForResponse(
    (r) =>
      (expected.urlPattern
        ? expected.urlPattern.test(new URL(r.url()).pathname)
        : r.url().endsWith('/api/attempts')) && r.request().method() === 'POST',
  );
  await action();
  expect((await saved).status()).toBe(expected.status ?? 201);
}
