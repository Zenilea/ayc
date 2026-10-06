import { expect, type Locator, type Page } from '@playwright/test';

/** Verifies answer feedback on the option rows identified by their stored keys. */
export async function expectMcqFeedback(
  item: Locator,
  pickedKey: string,
  answerKey: string,
) {
  const optionLabel = (key: string) =>
    item.locator(`label:has(input[type="radio"][value="${key}"])`);
  const expectOptionLetter = async (key: string) => {
    await expect(optionLabel(key).locator('[data-option-letter]')).toHaveText(
      /^[A-D]$/,
    );
  };

  if (pickedKey === answerKey) {
    await expectOptionLetter(answerKey);
    await expect(
      optionLabel(answerKey).getByText('Your answer · Correct answer', {
        exact: true,
      }),
    ).toBeVisible();
    return;
  }

  await expectOptionLetter(answerKey);
  await expectOptionLetter(pickedKey);
  await expect(
    optionLabel(answerKey).getByText('Correct answer', { exact: true }),
  ).toBeVisible();
  await expect(
    optionLabel(pickedKey).getByText('Your answer', { exact: true }),
  ).toBeVisible();
}

export async function gotoReady(page: Page, path: string) {
  const response = await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
  return response;
}

export async function reloadReady(page: Page) {
  const response = await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
  return response;
}

/**
 * Runs an action that saves an answer and waits for the POST /api/attempts to come back 201.
 * Feedback renders only from this response, but navigating away still needs the save to have completed.
 */
export async function saveAfter(
  page: Page,
  action: () => Promise<unknown>,
  expected: { urlPattern?: RegExp; status?: number } = {},
) {
  const requests: string[] = [];
  const recordRequest = (request: import('@playwright/test').Request) => {
    if (
      request.method() === 'POST' &&
      (expected.urlPattern
        ? expected.urlPattern.test(new URL(request.url()).pathname)
        : request.url().endsWith('/api/attempts'))
    )
      requests.push(request.url());
  };
  page.on('request', recordRequest);
  const saved = page.waitForResponse(
    (r) =>
      (expected.urlPattern
        ? expected.urlPattern.test(new URL(r.url()).pathname)
        : r.url().endsWith('/api/attempts')) && r.request().method() === 'POST',
  );
  try {
    await action();
    expect((await saved).status()).toBe(expected.status ?? 201);
    expect(requests).toHaveLength(1);
  } finally {
    page.off('request', recordRequest);
  }
}
