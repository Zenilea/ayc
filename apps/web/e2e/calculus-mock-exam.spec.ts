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

test.describe('full mock MCQ part changes', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'calculus-mock-mcq-reset@e2e.test',
      'x-ayc-dev-mock-count': '20',
    },
  });

  test('starts Part B at question one after submitting the last Part A question', async ({
    page,
  }) => {
    await startFullCalculusMock(page);

    const partA = page.getByRole('region', {
      name: 'Section I, Part A: no calculator',
    });
    const questionGrid = page.getByRole('complementary', {
      name: 'Question navigation',
    });
    const unansweredQuestions = questionGrid.getByRole('button', {
      name: /^Question \d+, unanswered$/,
    });
    const lastQuestionName = await unansweredQuestions
      .last()
      .getAttribute('aria-label');
    expect(lastQuestionName).toMatch(/^Question \d+, unanswered$/);
    const lastQuestionNumber = Number(
      lastQuestionName?.match(/Question (\d+)/)?.[1],
    );
    await questionGrid
      .getByRole('button', { name: lastQuestionName!, exact: true })
      .click();
    await expect(
      partA.getByText(
        `Question ${lastQuestionNumber} of ${lastQuestionNumber}`,
        { exact: true },
      ),
    ).toBeVisible();

    await submitCurrentPart(
      page,
      'Section I, Part A: no calculator',
      'Section I, Part B: calculator required',
      'mcq',
    );
    const partB = page.getByRole('region', {
      name: 'Section I, Part B: calculator required',
    });
    await expect(partB.getByText('Question 1 of 6')).toBeVisible();
    await expect(partB.getByRole('radio').first()).toBeVisible();
  });
});

test.describe('full mock FRQ part changes', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'calculus-mock-frq-reset@e2e.test',
      'x-ayc-dev-mock-count': '20',
    },
  });

  test('starts Part B at question one after submitting the last Part A question', async ({
    page,
  }) => {
    await startFullCalculusMock(page);
    await submitCurrentPart(
      page,
      'Section I, Part A: no calculator',
      'Section I, Part B: calculator required',
      'mcq',
    );
    await submitCurrentPart(
      page,
      'Section I, Part B: calculator required',
      'Section II, Part A: calculator required',
      'mcq',
      'section',
    );
    const frqPartA = page.getByRole('region', {
      name: 'Section II, Part A: calculator required',
    });
    await frqPartA.getByRole('button', { name: 'Next FRQ' }).click();
    await expect(
      frqPartA.getByText(
        'Section II, Part A: calculator required · Question 2 of 2',
      ),
    ).toBeVisible();
    await submitCurrentPart(
      page,
      'Section II, Part A: calculator required',
      'Section II, Part B: no calculator',
      'frq',
    );

    const frqPartB = page.getByRole('region', {
      name: 'Section II, Part B: no calculator',
    });
    await expect(
      frqPartB.getByText('Section II, Part B: no calculator · Question 1 of 4'),
    ).toBeVisible();
    await expect(frqPartB.getByLabel('Your response')).toBeVisible();
  });
});

async function startFullCalculusMock(page: import('@playwright/test').Page) {
  await gotoReady(page, '/c/calculus-bc/mock-exam');
  await page.getByRole('button', { name: 'Start full-length exam' }).click();
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
}

async function submitCurrentPart(
  page: import('@playwright/test').Page,
  currentPartName: string,
  nextPartName: string,
  section: 'mcq' | 'frq',
  transition: 'part' | 'section' = 'part',
) {
  const continueLabel =
    transition === 'section'
      ? 'Continue to Section II'
      : `Continue to ${nextPartName}`;
  const dialogName =
    transition === 'section'
      ? 'Submit Section I?'
      : `Continue from ${currentPartName}?`;
  const submitButton =
    section === 'mcq'
      ? page
          .getByRole('complementary', { name: 'Question navigation' })
          .getByRole('button', {
            name: transition === 'section' ? 'Submit Section I' : continueLabel,
            exact: true,
          })
      : page
          .getByRole('region', { name: currentPartName })
          .getByRole('button', { name: 'Submit exam', exact: true })
          .first();
  await submitButton.click();
  const dialog = page.getByRole('dialog', {
    name: dialogName,
  });
  const continueButton = dialog.getByRole('button', {
    name: continueLabel,
    exact: true,
  });
  await saveAfter(page, () => continueButton.click(), {
    urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/,
    status: 200,
  });
}
