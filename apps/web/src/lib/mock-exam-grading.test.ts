import { describe, expect, it, vi } from 'vitest';
import {
  createMockExam,
  ensureUser,
  mockExamById,
  saveFrqMockAnswer,
  startFrqSection,
} from '@ayc/db';
import { getQuestionBank, getCourse } from '@ayc/content';
import { gradeMockFrqs } from './mock-exam-grading';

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
    });
    const grader = vi.fn();
    await gradeMockFrqs(exam, undefined, grader);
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
    });
    await startFrqSection(user.id, exam.id, 90);
    await saveFrqMockAnswer(
      user.id,
      exam.id,
      question!.id,
      'A developed answer.',
      1,
    );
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

    await gradeMockFrqs(stored!, question!.id, async () => ({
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
