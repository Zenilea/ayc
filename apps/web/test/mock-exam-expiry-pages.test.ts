import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement } from 'react';
import {
  createMockExam,
  ensureUser,
  mockExamById,
  saveMockExamAnswer,
} from '@ayc/db';
import { getAllQuestions, getCourse, type Question } from '@ayc/content';
import { randomUUID } from 'node:crypto';
import { MockExamGradeRetry } from '@/components/MockExamGradeRetry';
import { markMockExamSubmitted } from './helpers/mock-exams';

const { mockedIdentity } = vi.hoisted(() => ({
  mockedIdentity: vi.fn(async () => 'mock-pages@e2e.test'),
}));
vi.mock('@/lib/auth', () => ({ identity: mockedIdentity }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
}));

import CoursePage from '@/app/c/[course]/page';
import MockExamReportPage from '@/app/c/[course]/mock-exam/[id]/page';

async function createExpiredExam(offset: number) {
  const course = await getCourse('biology');
  const questions = await getAllQuestions(course!);
  const question = questions.filter(
    (item): item is Extract<Question, { kind: 'mcq' }> => item.kind === 'mcq',
  )[offset]!;
  const user = await ensureUser(`mock-pages-${randomUUID()}@e2e.test`);
  const exam = await createMockExam({
    userId: user.id,
    course: 'biology',
    length: 'half',
    questionIds: [question.id],
    minutes: 1,
  });
  await saveMockExamAnswer(user.id, exam.id, question.id, question.answer!, 1);
  mockedIdentity.mockResolvedValue(user.email);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(new Date(exam.deadlineAt!).getTime() + 30_001));
  return { user, exam };
}

afterEach(() => vi.useRealTimers());

function childrenOf(node: unknown): unknown[] {
  if (Array.isArray(node)) return node;
  if (isValidElement(node))
    return [(node.props as { children?: unknown }).children];
  return [];
}
function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  return childrenOf(node).map(textOf).join(' ');
}
function findElement(
  node: unknown,
  type: unknown,
  predicate: (element: ReactElement) => boolean = () => true,
): ReactElement | undefined {
  if (Array.isArray(node))
    return node.map((item) => findElement(item, type, predicate)).find(Boolean);
  if (!isValidElement(node)) return undefined;
  if (node.type === type && predicate(node)) return node;
  return findElement(
    (node.props as { children?: unknown }).children,
    type,
    predicate,
  );
}
function containsElement(node: unknown, type: string): boolean {
  if (Array.isArray(node))
    return node.some((item) => containsElement(item, type));
  if (!isValidElement(node)) return false;
  return (
    node.type === type ||
    containsElement((node.props as { children?: unknown }).children, type)
  );
}

describe('expired mock exam page handling', () => {
  it('does not write while viewing a course page with an expired exam', async () => {
    const { user, exam } = await createExpiredExam(0);
    await CoursePage({ params: Promise.resolve({ course: 'biology' }) });
    expect(await mockExamById(user.id, exam.id)).toMatchObject({
      submittedAt: null,
      correct: null,
    });
  });

  it('does not write when opening a report for an expired exam', async () => {
    const { user, exam } = await createExpiredExam(1);
    await expect(
      MockExamReportPage({
        params: Promise.resolve({ course: 'biology', id: exam.id }),
      }),
    ).rejects.toThrow('notFound');
    expect(await mockExamById(user.id, exam.id)).toMatchObject({
      submittedAt: null,
      correct: null,
    });
  });

  it('renders a legacy score without writing it during report rendering', async () => {
    const course = await getCourse('biology');
    const question = (await getAllQuestions(course!)).find(
      (item): item is Extract<Question, { kind: 'mcq' }> => item.kind === 'mcq',
    )!;
    const user = await ensureUser(`mock-pages-${randomUUID()}@e2e.test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'half',
      questionIds: [question.id],
      minutes: 1,
    });
    await saveMockExamAnswer(
      user.id,
      exam.id,
      question.id,
      question.answer!,
      1,
    );
    await markMockExamSubmitted(user.id, exam.id);
    mockedIdentity.mockResolvedValue(user.email);
    const report = await MockExamReportPage({
      params: Promise.resolve({ course: 'biology', id: exam.id }),
    });
    expect(textOf(report).replace(/\s+/g, ' ')).toContain('1 of 1 correct');
    expect((await mockExamById(user.id, exam.id))?.correct).toBeNull();
  });

  it('renders a retry action when a submitted FRQ has no grade entry', async () => {
    const questions = await getAllQuestions('biology');
    const mcq = questions.find(
      (item): item is Extract<Question, { kind: 'mcq' }> => item.kind === 'mcq',
    )!;
    const frq = questions.find(
      (item): item is Extract<Question, { kind: 'frq' }> => item.kind === 'frq',
    )!;
    const user = await ensureUser(`mock-pages-${randomUUID()}@e2e.test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [mcq.id],
      frqQuestionIds: [frq.id],
      minutes: null,
    });
    await markMockExamSubmitted(user.id, exam.id);
    mockedIdentity.mockResolvedValue(user.email);

    const report = await MockExamReportPage({
      params: Promise.resolve({ course: 'biology', id: exam.id }),
    });
    const retry = findElement(report, MockExamGradeRetry);

    expect(retry?.props).toMatchObject({
      examId: exam.id,
      questionId: frq.id,
    });
    expect(textOf(report).replace(/\s+/g, ' ')).toContain('Not graded yet');
  });

  it('keeps a submitted unit test out of the course mock exam history', async () => {
    mockedIdentity.mockResolvedValue('mock-history-kind@e2e.test');
    const user = await ensureUser('mock-history-kind@e2e.test');
    const question = (await getAllQuestions('biology')).find(
      (item): item is Extract<Question, { kind: 'mcq' }> => item.kind === 'mcq',
    )!;
    const unitTest = await createMockExam({
      userId: user.id,
      course: 'biology',
      kind: 'unit',
      unit: 1,
      length: 'full',
      questionIds: [question.id],
      minutes: null,
    });
    await markMockExamSubmitted(user.id, unitTest.id);
    const page = await CoursePage({
      params: Promise.resolve({ course: 'biology' }),
    });
    const mockSection = findElement(page, 'section', (element) =>
      textOf(element).includes('Mock exams'),
    );
    expect(mockSection).toBeTruthy();
    expect(containsElement(mockSection, 'ul')).toBe(false);
  });
});
