import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockExam, ensureUser, mockExamById, saveMockExamAnswer, claimMockExam } from '@ayc/db';
import { getAllQuestions, getCourse } from '@ayc/content';

const { mockedIdentity } = vi.hoisted(() => ({ mockedIdentity: vi.fn(async () => 'mock-pages@e2e.test') }));
vi.mock('@/lib/auth', () => ({ identity: mockedIdentity }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('notFound'); } }));

import CoursePage from '@/app/c/[course]/page';
import MockExamReportPage from '@/app/c/[course]/mock-exam/[id]/page';

async function createExpiredExam(offset: number) {
  const course = await getCourse('biology');
  const questions = await getAllQuestions(course!);
  const question = questions.filter((item) => item.kind === 'mcq' && item.answer && item.options?.length)[offset]!;
  const user = await ensureUser('mock-pages@e2e.test');
  const exam = await createMockExam({ userId: user.id, course: 'biology', length: 'half', questionIds: [question.id], minutes: 1 });
  await saveMockExamAnswer(user.id, exam.id, question.id, question.answer!);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(new Date(exam.deadlineAt!).getTime() + 30_001));
  return { user, exam };
}

afterEach(() => vi.useRealTimers());

describe('expired mock exam page handling', () => {
  it('finalizes an abandoned exam while viewing the course page', async () => {
    const { user, exam } = await createExpiredExam(0);
    await CoursePage({ params: Promise.resolve({ course: 'biology' }) });
    expect((await mockExamById(user.id, exam.id))?.correct).toBe(1);
  });

  it('finalizes an abandoned exam when opening its report', async () => {
    const { user, exam } = await createExpiredExam(1);
    const report = await MockExamReportPage({ params: Promise.resolve({ course: 'biology', id: exam.id }) });
    expect(report).toBeTruthy();
    expect((await mockExamById(user.id, exam.id))?.correct).toBe(1);
  });

  it('recovers a missing score from a claimed report row and stored answers', async () => {
    const course = await getCourse('biology');
    const question = (await getAllQuestions(course!)).find((item) => item.kind === 'mcq' && item.answer && item.options?.length)!;
    const user = await ensureUser('mock-pages@e2e.test');
    const exam = await createMockExam({ userId: user.id, course: 'biology', length: 'half', questionIds: [question.id], minutes: 1 });
    await saveMockExamAnswer(user.id, exam.id, question.id, question.answer!);
    await claimMockExam(user.id, exam.id);
    const report = await MockExamReportPage({ params: Promise.resolve({ course: 'biology', id: exam.id }) });
    expect(report).toBeTruthy();
    expect((await mockExamById(user.id, exam.id))?.correct).toBe(1);
  });
});
