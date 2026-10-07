import { expect, test, type Locator } from '@playwright/test';
import { gotoReady, saveAfter } from './helpers';

test.use({
  extraHTTPHeaders: {
    'x-ayc-dev-user': 'mock-exam-mobile@e2e.test',
    'x-ayc-dev-mock-count': '4',
  },
});

test('mobile mock exam answer, question grid, and submit stay reachable', async ({
  page,
}) => {
  await gotoReady(page, '/c/biology/mock-exam');
  await expect(
    page.locator('[data-exam-launcher-hydrated="true"]'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Start half-length exam' }).click();
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  const footer = page.locator('.fixed.inset-x-0.bottom-0');
  await expect(footer).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const timer = page
    .getByRole('region', { name: 'Exam controls' })
    .getByRole('timer', { name: 'Time remaining' });
  await expect(timer).toBeVisible();
  const timerBox = await timer.boundingBox();
  expect(timerBox).not.toBeNull();
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  expect(timerBox!.y + timerBox!.height).toBeLessThanOrEqual(viewportHeight);
  await saveAfter(
    page,
    () => page.locator('input[type="radio"][value="A"]').check(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
  );
  await footer.getByRole('button', { name: 'Question list' }).click();
  const grid = page.getByRole('dialog', { name: 'Question list' });
  await expect(grid.getByRole('button', { name: /Question 4/ })).toBeVisible();
  await grid.getByRole('button', { name: /Question 4/ }).click();
  await expect(page.getByText('Question 4 of 4')).toBeVisible();
  await footer.getByRole('button', { name: 'Submit Section I' }).click();
  const confirm = page.getByRole('dialog', { name: 'Submit Section I?' });
  await expect(confirm).toBeVisible();
  await saveAfter(
    page,
    () =>
      confirm.getByRole('button', { name: 'Continue to Section II' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  await saveAfter(
    page,
    async () => {
      const response = page.getByLabel('Your response');
      await response.fill(
        'The structure explains the relevant process and its effect.',
      );
      await response.press('Tab');
    },
    { urlPattern: /\/api\/mock-exams\/[^/]+\/answers$/, status: 200 },
  );
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  const frqConfirm = page.getByRole('dialog', { name: 'Submit Section II?' });
  await expect(frqConfirm).toBeVisible();
  await saveAfter(
    page,
    () => frqConfirm.getByRole('button', { name: 'Submit exam' }).click(),
    { urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/, status: 200 },
  );
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Section II results' }),
  ).toBeVisible();
});

test('each timed section warns near zero and auto-submits once', async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const nativeTimeout = window.setTimeout;
    window.setTimeout = new Proxy(nativeTimeout, {
      apply(target, thisArg, [handler, delay, ...args]) {
        // Keep the response debounce pending so the Section II deadline flushes it.
        return Reflect.apply(target, thisArg, [
          handler,
          delay === 800 ? 120_000 : delay,
          ...args,
        ]);
      },
    });
  });
  await gotoReady(page, '/c/biology/mock-exam');
  await page.getByRole('button', { name: 'Start half-length exam' }).click();
  await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
  const submitted: string[] = [];
  page.on('response', (response) => {
    if (
      response.url().endsWith('/submit') &&
      response.request().method() === 'POST'
    ) {
      submitted.push(response.url());
    }
  });

  await page.clock.fastForward(40 * 60 * 1000);
  await expect(
    page.getByText('Five minutes remaining.', { exact: true }).last(),
  ).toBeVisible();
  await page.clock.fastForward(4 * 60 * 1000);
  await expect(
    page.getByText('One minute remaining.', { exact: true }).last(),
  ).toBeVisible();
  await saveAfter(page, () => page.clock.fastForward(60 * 1000), {
    urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/,
    status: 200,
  });
  await expect(page.getByText(/Section II · Question 1 of/)).toBeVisible();
  expect(submitted).toHaveLength(1);
  await page.clock.fastForward(40 * 60 * 1000);
  await expect(
    page.getByText('Five minutes remaining.', { exact: true }).last(),
  ).toBeVisible();
  await page.clock.fastForward(4 * 60 * 1000);
  await expect(
    page.getByText('One minute remaining.', { exact: true }).last(),
  ).toBeVisible();
  await page.getByLabel('Your response').fill('Draft saved at timeout.');
  await saveAfter(page, () => page.clock.fastForward(60 * 1000), {
    urlPattern: /\/api\/mock-exams\/[^/]+\/submit$/,
    status: 200,
  });
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expect(
    page.getByText('Draft saved at timeout.', { exact: true }),
  ).toBeVisible();
  expect(submitted).toHaveLength(2);
  await page.clock.fastForward(5_000);
  expect(submitted).toHaveLength(2);
});

test.describe('stimulus heading spacing', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'mock-exam-mobile-stimulus@e2e.test',
      'x-ayc-dev-mock-count': '10',
    },
  });

  test('the sticky question bar does not cover a stimulus heading', async ({
    page,
  }) => {
    await gotoReady(page, '/c/biology/mock-exam');
    await page.getByRole('button', { name: 'Start half-length exam' }).click();
    await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();
    const controls = page.getByRole('region', { name: 'Exam controls' });
    const stimulus = page.getByRole('region', { name: 'Question stimulus' });
    const questionListButton = controls.getByRole('button', {
      name: 'Question list',
      exact: true,
    });
    let stimulusFound = (await stimulus.count()) > 0;
    if (!stimulusFound) {
      await questionListButton.click();
      const questionList = page.getByRole('dialog', { name: 'Question list' });
      const questionButtons = questionList.getByRole('button', {
        name: /^Question \d+/,
      });
      const questionCount = await questionButtons.count();
      for (let index = 0; index < questionCount && !stimulusFound; index += 1) {
        const button = questionButtons.nth(index);
        const name = await button.getAttribute('aria-label');
        expect(name).toBeTruthy();
        await questionList
          .getByRole('button', { name: name!, exact: true })
          .click();
        await expect(
          page.getByText(new RegExp(`^Question ${index + 1} of \\d+$`)),
        ).toBeVisible();
        stimulusFound = (await stimulus.count()) > 0;
        if (!stimulusFound && index < questionCount - 1) {
          await questionListButton.click();
        }
      }
    }
    expect(stimulusFound).toBe(true);
    const heading = stimulus.getByRole('heading');
    await expect(heading).toBeVisible();
    await heading.scrollIntoViewIfNeeded();
    const examRegion = page.getByRole('region').filter({ has: stimulus });
    const stickyBar = examRegion
      .getByText(/^Question \d+ of \d+$/)
      .locator('..');
    await expect
      .poll(async () => {
        const headingBox = await heading.boundingBox();
        const stickyBox = await stickyBar.boundingBox();
        return Boolean(
          headingBox &&
          stickyBox &&
          headingBox.y >= stickyBox.y + stickyBox.height,
        );
      })
      .toBe(true);
  });
});

test.describe('sticky option clearance', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'mock-exam-mobile-option-clearance@e2e.test',
      'x-ayc-dev-mock-count': '10',
    },
  });

  test('the fixed submit controls do not cover the last answer option', async ({
    page,
  }) => {
    await gotoReady(page, '/c/biology/mock-exam');
    await page.getByRole('button', { name: 'Start half-length exam' }).click();
    await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();

    await expect
      .poll(() =>
        page
          .locator('html')
          .evaluate((element) =>
            Number.parseFloat(getComputedStyle(element).scrollPaddingBottom),
          ),
      )
      .toBeGreaterThan(0);

    const lastRadio = page.getByRole('radio').last();
    const storedKey = await lastRadio.getAttribute('value');
    expect(storedKey).toBeTruthy();
    const lastOption = page.locator(
      `label:has(input[type="radio"][value="${storedKey}"])`,
    );
    await lastRadio.focus();
    await expect(lastRadio).toBeFocused();
    await expect(lastOption).toBeInViewport();

    const controls = page.getByRole('region', { name: 'Exam controls' });
    await expect
      .poll(async () => {
        const optionBox = await lastOption.boundingBox();
        const controlsBox = await controls.boundingBox();
        return Boolean(
          optionBox &&
          controlsBox &&
          optionBox.y + optionBox.height <= controlsBox.y,
        );
      })
      .toBe(true);
  });
});

test.describe('mobile table stimulus containment', () => {
  test.use({
    extraHTTPHeaders: {
      'x-ayc-dev-user': 'mock-exam-mobile-table@e2e.test',
      'x-ayc-dev-mock-count': '99',
    },
  });

  test('the table scrolls inside the question and focused options clear the controls', async ({
    page,
  }) => {
    // The scan may navigate through every Unit 1 question to find a wide table.
    test.setTimeout(60_000);

    await gotoReady(page, '/c/biology/mock-exam?kind=unit&unit=1');
    await page.getByRole('button', { name: 'Start unit test' }).click();
    await expect(page.locator('[data-exam-hydrated="true"]')).toBeVisible();

    const controls = page.getByRole('region', { name: 'Exam controls' });
    const questionListButton = controls.getByRole('button', {
      name: 'Question list',
      exact: true,
    });
    const exam = page.getByRole('region', { name: 'Section I' });
    let stimulus = exam.getByRole('region', { name: 'Question stimulus' });
    let wrapper = stimulus.getByRole('region', { name: 'Scrollable table' });
    await questionListButton.click();
    const questionList = page.getByRole('dialog', { name: 'Question list' });
    const questionButtons = questionList.getByRole('button', {
      name: /^Question \d+,/,
    });
    const questionCount = await questionButtons.count();
    const firstQuestionLabel = await questionButtons
      .first()
      .getAttribute('aria-label');
    if (!firstQuestionLabel)
      throw new Error('Question navigation button needs a label.');
    await questionList
      .getByRole('button', { name: firstQuestionLabel, exact: true })
      .click();
    await expect(questionList).not.toBeVisible();
    let overflowingWrapper: Locator | undefined;

    for (let index = 0; index < questionCount; index++) {
      stimulus = exam.getByRole('region', { name: 'Question stimulus' });
      wrapper = stimulus.getByRole('region', { name: 'Scrollable table' });
      if (
        (await wrapper.count()) > 0 &&
        (await wrapper.evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ))
      ) {
        overflowingWrapper = wrapper;
        break;
      }

      if (index < questionCount - 1) {
        await questionListButton.click();
        const button = questionButtons.nth(index + 1);
        const label = await button.getAttribute('aria-label');
        if (!label)
          throw new Error('Question navigation button needs a label.');
        await questionList
          .getByRole('button', { name: label, exact: true })
          .click();
        await expect(questionList).not.toBeVisible();
      }
    }

    if (!overflowingWrapper)
      throw new Error(
        'Biology Unit 1 has no stimulus table wider than its scroll wrapper.',
      );
    wrapper = overflowingWrapper;
    await expect(wrapper).toBeVisible();
    await expect(wrapper.getByRole('table')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      .toBe(true);
    await expect
      .poll(() =>
        wrapper.evaluate(
          (element) => element.scrollWidth > element.clientWidth,
        ),
      )
      .toBe(true);

    const lastRadio = exam.getByRole('radio').last();
    const storedKey = await lastRadio.getAttribute('value');
    if (!storedKey)
      throw new Error('Multiple-choice options need stored keys.');
    const lastOption = exam.locator(
      `label:has(input[type="radio"][value="${storedKey}"])`,
    );
    await lastRadio.focus();
    await expect(lastRadio).toBeFocused();
    await expect(lastOption).toBeInViewport();
    await expect
      .poll(async () => {
        const optionBox = await lastOption.boundingBox();
        const controlsBox = await controls.boundingBox();
        return Boolean(
          optionBox &&
          controlsBox &&
          optionBox.y + optionBox.height <= controlsBox.y,
        );
      })
      .toBe(true);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      .toBe(true);
  });
});
