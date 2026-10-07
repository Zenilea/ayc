import { describe, expect, it, vi } from 'vitest';
import {
  createMockExam,
  claimFrqMockGradeRetry,
  ensureUser,
  reserveAiBudget,
  saveFrqMockGrade,
  getDb,
  schema,
  mockExamById,
  saveFrqMockAnswer,
  startFrqSection,
} from '@ayc/db';
import { getQuestionBank, getCourse } from '@ayc/content';
import { gradeMockFrqs } from './mock-exam-grading';
import { finishMockExam } from './mock-exam-submit';

describe('mock exam FRQ grading', () => {
  it('scores an empty response as zero without invoking the grader', async () => {
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find((item) => item.kind === 'frq');
    expect(question).toBeTruthy();
    const user = await ensureUser(`mock-empty-${crypto.randomUUID()}@test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [],
      frqQuestionIds: [question!.id],
      minutes: null,
      frqMinutes: 90,
    });
    await startFrqSection(user.id, exam.id);
    await finishMockExam(user.id, exam);
    const grader = vi.fn();
    const submitted = await mockExamById(user.id, exam.id);
    expect(submitted?.frqGrades[question!.id]).toMatchObject({
      status: 'pending',
      pendingAt: expect.any(String),
    });
    await gradeMockFrqs(submitted!, undefined, grader);
    expect(grader).not.toHaveBeenCalled();
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question!.id],
    ).toMatchObject({
      status: 'graded',
      total: 0,
      summary: '',
      criteria: expect.arrayContaining([
        expect.objectContaining({ feedback: '' }),
      ]),
    });
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question!.id],
    ).not.toHaveProperty('answerStatus');
  });

  it('stores a failed grade and retries it successfully', async () => {
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find((item) => item.kind === 'frq');
    expect(course && question).toBeTruthy();
    const user = await ensureUser(`mock-grade-${crypto.randomUUID()}@test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [],
      frqQuestionIds: [question!.id],
      minutes: null,
      frqMinutes: 90,
    });
    await startFrqSection(user.id, exam.id);
    await saveFrqMockAnswer(
      user.id,
      exam.id,
      question!.id,
      'A developed answer.',
      1,
    );
    await finishMockExam(user.id, exam);
    const stored = await mockExamById(user.id, exam.id);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await gradeMockFrqs(stored!, undefined, async () => {
      throw new Error('grader unavailable');
    });
    const failedBudget = (
      await (await getDb()).select().from(schema.aiUsageBudgets)
    ).find((budget) => budget.userId === user.id);
    expect(failedBudget?.used).toBe(0);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('Mock exam FRQ grading failed', {
      examId: exam.id,
      questionId: question!.id,
      error: 'grader unavailable',
    });
    warn.mockRestore();
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question!.id],
    ).toMatchObject({
      status: 'failed',
    });

    const retried = await claimFrqMockGradeRetry(
      user.id,
      exam.id,
      question!.id,
    );
    await gradeMockFrqs(retried!, question!.id, async () => ({
      criteria: question!.rubric!.map((criterion) => ({
        awarded: 0,
        max: criterion.points,
        feedback: 'Add one specific detail.',
      })),
      total: 0,
      max: question!.rubric!.reduce(
        (sum, criterion) => sum + criterion.points,
        0,
      ),
      summary: 'Add a specific detail.',
      model: 'stub',
    }));
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question!.id],
    ).toMatchObject({
      status: 'graded',
      model: 'stub',
      total: 0,
    });
  });

  it('marks grading failed when the grade save and budget refund both throw', async () => {
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find((item) => item.kind === 'frq');
    expect(course && question).toBeTruthy();
    const user = await ensureUser(
      `mock-grade-write-fail-${crypto.randomUUID()}@test`,
    );
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [],
      frqQuestionIds: [question!.id],
      minutes: null,
      frqMinutes: 90,
    });
    await startFrqSection(user.id, exam.id);
    await saveFrqMockAnswer(
      user.id,
      exam.id,
      question!.id,
      'A developed answer.',
      1,
    );
    await finishMockExam(user.id, exam);
    const submitted = await mockExamById(user.id, exam.id);
    let saveCount = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await gradeMockFrqs(
      submitted!,
      undefined,
      async () => ({
        criteria: [],
        total: 0,
        max: 1,
        summary: 'Done.',
        model: 'test',
      }),
      new Date(),
      {
        refund: async () => {
          throw new Error('refund unavailable');
        },
        saveGrade: async (...args) => {
          saveCount++;
          if (saveCount === 1) throw new Error('grade save unavailable');
          return saveFrqMockGrade(...args);
        },
      },
    );
    warn.mockRestore();
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question!.id],
    ).toMatchObject({ status: 'failed' });
  });

  it('reserves a whole section before grading and retries after the reset', async () => {
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const questions = bank?.all
      .filter((item) => item.kind === 'frq')
      .slice(0, 6);
    expect(questions).toHaveLength(6);
    const user = await ensureUser(`mock-budget-${crypto.randomUUID()}@test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [],
      frqQuestionIds: questions!.map((question) => question.id),
      minutes: null,
      frqMinutes: 90,
    });
    await startFrqSection(user.id, exam.id);
    for (const [index, question] of questions!.entries()) {
      await saveFrqMockAnswer(
        user.id,
        exam.id,
        question.id,
        `Response ${index + 1}.`,
        index + 1,
      );
    }
    await finishMockExam(user.id, exam);
    const now = new Date('2026-10-06T12:00:00.000Z');
    const previousWindow = new Date(now.getTime() - 1_000);
    expect(await reserveAiBudget(user.id, 'grade', 38, previousWindow)).toBe(
      true,
    );

    const grader = vi.fn(async () => ({
      criteria: [],
      total: 0,
      max: 0,
      summary: 'Add a detail.',
      model: 'test',
    }));
    await gradeMockFrqs(
      (await mockExamById(user.id, exam.id))!,
      undefined,
      grader,
      now,
    );
    const graded = (await mockExamById(user.id, exam.id))!;
    expect(grader).not.toHaveBeenCalled();
    expect(
      Object.values(graded.frqGrades).filter(
        (grade) => grade.status === 'graded',
      ),
    ).toHaveLength(0);
    expect(
      Object.values(graded.frqGrades).filter(
        (grade) => grade.status === 'failed',
      ),
    ).toHaveLength(6);
    expect(
      Object.values(graded.frqGrades)
        .filter((grade) => grade.status === 'failed')
        .every(
          (grade) =>
            grade.status === 'failed' &&
            grade.error?.startsWith(
              'Daily grading limit reached. It resets at ',
            ),
        ),
    ).toBe(true);

    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000 + 1);
    for (const question of questions!) {
      if (graded.frqGrades[question.id]?.status !== 'failed') continue;
      const retry = await claimFrqMockGradeRetry(
        user.id,
        exam.id,
        question.id,
        tomorrow,
      );
      await gradeMockFrqs(retry!, question.id, grader, tomorrow);
    }
    const retried = (await mockExamById(user.id, exam.id))!;
    expect(
      Object.values(retried.frqGrades).every(
        (grade) => grade.status === 'graded',
      ),
    ).toBe(true);
    expect(grader).toHaveBeenCalledTimes(6);
  });
});
