import { describe, expect, it, vi } from 'vitest';
import {
  createMockExam,
  claimFrqMockGradeRetry,
  ensureUser,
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
    const question = bank?.all.find(
      (item) => item.kind === 'frq' && item.rubric?.length,
    );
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
    });
  });

  it('stores a failed grade and retries it successfully', async () => {
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find(
      (item) => item.kind === 'frq' && item.rubric?.length,
    );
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
});
