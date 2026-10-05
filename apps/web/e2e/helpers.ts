import { expect, type Page } from '@playwright/test';

/**
 * Runs an action that saves an answer and waits for the POST /api/attempts to come back 201.
 * Feedback renders client-side before the save finishes, so navigating on feedback alone races.
 */
export async function saveAfter(page: Page, action: () => Promise<unknown>) {
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/attempts') && r.request().method() === 'POST');
  await action();
  expect((await saved).status()).toBe(201);
}
