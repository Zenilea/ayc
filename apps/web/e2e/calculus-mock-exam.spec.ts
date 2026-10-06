import { expect, test } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.describe('manual part navigation', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'calculus-mock-parts@e2e.test',
    },
  });

  test('Calculus mock locks each timed part before continuing', async ({
    page,
  }) => {
    await gotoReady(page, '/c/calculus-bc/mock-exam');
    await page.getByRole('button', { name: 'Start half-length exam' }).click();
    await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();

    const partA = page.getByRole('region', {
      name: 'Section I, Part A: no calculator',
    });
    await expect(partA).toBeVisible();
    await saveAfter(
      page,
      () => partA.locator('input[type="radio"][value="A"]').check(),
      { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
    );
    await page
      .getByRole('complementary', { name: 'Question navigation' })
      .getByRole('button', {
        name: 'Continue to Section I, Part B: calculator required',
      })
      .click();
    const confirmA = page.getByRole('dialog', {
      name: 'Continue from Section I, Part A: no calculator?',
    });
    await expect(confirmA).toBeVisible();
    await expect(confirmA).toContainText('This part locks when you continue.');
    await saveAfter(
      page,
      () =>
        confirmA
          .getByRole('button', {
            name: 'Continue to Section I, Part B: calculator required',
          })
          .click(),
      { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
    );
    await expect(
      page.getByRole('region', {
        name: 'Section I, Part B: calculator required',
      }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('region', {
          name: 'Section I, Part B: calculator required',
        })
        .getByRole('timer', { name: 'Time remaining' }),
    ).toBeVisible();
  });
});

test.describe('timer expiry', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'calculus-mock-expiry@e2e.test',
    },
  });

  test('an expired Calculus part advances once and starts the next full timer', async ({
    page,
  }) => {
    await page.clock.install();
    await gotoReady(page, '/c/calculus-bc/mock-exam');
    await page.getByRole('button', { name: 'Start half-length exam' }).click();
    const partA = page.getByRole('region', {
      name: 'Section I, Part A: no calculator',
    });
    await expect(partA).toBeVisible();
    await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();

    await saveAfter(page, () => page.clock.fastForward(32 * 60 * 1000), {
      urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/,
      status: 200,
    });

    const partB = page.getByRole('region', {
      name: 'Section I, Part B: calculator required',
    });
    await expect(partB).toBeVisible();
    const timerText = await partB
      .getByRole('timer', { name: 'Time remaining' })
      .innerText();
    const timer = timerText.match(/^Time left: (\d{1,2}):(\d{2})$/);
    expect(timer).not.toBeNull();
    const remainingSeconds = Number(timer?.[1]) * 60 + Number(timer?.[2]);
    expect(remainingSeconds).toBeGreaterThan(18 * 60 + 30);
    expect(remainingSeconds).toBeLessThanOrEqual(19 * 60);
    await expect(
      page.getByRole('region', {
        name: 'Section II, Part A: calculator required',
      }),
    ).toHaveCount(0);
  });
});
