import {
  attemptsForQuestions,
  createMockExam,
  courseProgress,
  ensureUser,
  mockExamById,
  saveMockExamAnswer,
  getDb,
} from '@ayc/db';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import type { Question } from '@ayc/content';
import { loadMockBank } from './mock-exam';
import { finishMockExam } from './mock-exam-submit';
import * as reviewQueue from './review/queue';
import { markMockExamSubmitted } from '../../test/helpers/mock-exams';

describe('finishMockExam', () => {
  it('rolls back the claim and every attempt after a bad answer, then retries safely', async () => {
    const user = await ensureUser(`mock-submit-${crypto.randomUUID()}@test`);
    const bank = await loadMockBank('biology');
    expect(bank).toBeDefined();
    if (!bank) return;

    const questions = bank.all
      .filter(
        (question): question is Extract<Question, { kind: 'mcq' }> =>
          question.kind === 'mcq' &&
          question.options.some((option) => option.key === question.answer),
      )
      .slice(0, 3);
    expect(questions).toHaveLength(3);
    const exam = await createMockExam({
      userId: user.id,
      course: bank.course.slug,
      length: 'full',
      questionIds: questions.map((question) => question.id),
      minutes: null,
    });
    const validAnswers = Object.fromEntries(
      questions.map((question) => [question.id, question.answer as string]),
    );
    const db = await getDb();
    const failedAnswers = {
      ...validAnswers,
      [questions[2]!.id]: 'invalid',
    };
    const { saveMockExamAnswer } = await import('@ayc/db');
    for (const [index, question] of questions.entries()) {
      await saveMockExamAnswer(
        user.id,
        exam.id,
        question.id,
        failedAnswers[question.id]!,
        index + 1,
        db,
      );
    }

    const first = await finishMockExam(user.id, exam);
    expect(first).toEqual({ error: 400 });
    const afterFailure = await mockExamById(user.id, exam.id, db);
    expect(afterFailure?.submittedAt).toBeNull();
    expect(
      await attemptsForQuestions(user.id, exam.questionIds, db),
    ).toHaveLength(0);

    for (const [index, question] of questions.entries()) {
      await saveMockExamAnswer(
        user.id,
        exam.id,
        question.id,
        validAnswers[question.id]!,
        index + 4,
        db,
      );
    }
    const submitted = await finishMockExam(user.id, exam);
    expect(submitted).toHaveProperty('score.correct', 3);
    if (!('score' in submitted)) throw new Error('Exam submission failed');
    const retry = await finishMockExam(user.id, exam);
    expect(retry).toMatchObject({
      score: submitted.score,
      duplicate: true,
      exam: { id: exam.id },
    });
    const afterSuccess = await mockExamById(user.id, exam.id, db);
    expect(afterSuccess?.submittedAt).toBeInstanceOf(Date);
    expect(afterSuccess?.correct).toBe(3);
    expect(
      await attemptsForQuestions(user.id, exam.questionIds, db),
    ).toHaveLength(3);
  });

  it('recovers a claimed score on retry without recording duplicate attempts', async () => {
    const user = await ensureUser(`mock-retry-${crypto.randomUUID()}@test`);
    const bank = await loadMockBank('biology');
    expect(bank).toBeDefined();
    if (!bank) return;
    const question = bank.all.find(
      (item): item is Extract<Question, { kind: 'mcq' }> =>
        item.kind === 'mcq' &&
        item.options.some((option) => option.key === item.answer),
    );
    expect(question).toBeDefined();
    if (!question) return;

    const exam = await createMockExam({
      userId: user.id,
      course: bank.course.slug,
      length: 'full',
      questionIds: [question.id],
      minutes: null,
    });
    await saveMockExamAnswer(user.id, exam.id, question.id, question.answer, 1);
    await markMockExamSubmitted(user.id, exam.id);

    const result = await finishMockExam(user.id, exam);
    expect(result).toHaveProperty('score.correct', 1);
    expect((await mockExamById(user.id, exam.id))?.correct).toBe(1);
    expect(await attemptsForQuestions(user.id, [question.id])).toHaveLength(0);
  });

  it('saves score, answers, and progress when review SQL fails', async () => {
    const user = await ensureUser(
      `mock-review-failure-${crypto.randomUUID()}@test`,
    );
    const bank = await loadMockBank('biology');
    expect(bank).toBeDefined();
    if (!bank) return;
    const question = bank.all.find(
      (item): item is Extract<Question, { kind: 'mcq' }> =>
        item.kind === 'mcq' &&
        item.options.some((option) => option.key !== item.answer),
    );
    if (question?.kind !== 'mcq') return;
    const wrongAnswer = question.options.find(
      (option) => option.key !== question.answer,
    )?.key;
    expect(wrongAnswer).toBeDefined();
    if (!wrongAnswer) return;

    const exam = await createMockExam({
      userId: user.id,
      course: bank.course.slug,
      length: 'full',
      questionIds: [question.id],
      minutes: null,
    });
    await saveMockExamAnswer(user.id, exam.id, question.id, wrongAnswer, 1);

    const realReviewAnAttempt = reviewQueue.reviewAnAttempt;
    const reviewSpy = vi
      .spyOn(reviewQueue, 'reviewAnAttempt')
      .mockImplementation(async (input) => {
        if (input.userId !== user.id) return realReviewAnAttempt(input);
        await input.db!.execute(sql`select * from forced_review_failure`);
        return 'ignored';
      });
    try {
      const result = await finishMockExam(user.id, exam);

      expect(result).toHaveProperty('score.correct', 0);
      const saved = await mockExamById(user.id, exam.id);
      expect(saved?.submittedAt).toBeInstanceOf(Date);
      expect(saved?.answers[question.id]).toBe(wrongAnswer);
      expect(saved?.correct).toBe(0);
      expect(await attemptsForQuestions(user.id, [question.id])).toHaveLength(
        1,
      );
      expect(await courseProgress(user.id, bank.course.slug)).toEqual({
        started: 1,
        mastered: 0,
      });
      expect(
        reviewSpy.mock.calls.filter(([input]) => input.userId === user.id),
      ).toHaveLength(1);
    } finally {
      reviewSpy.mockRestore();
    }
  });
});
