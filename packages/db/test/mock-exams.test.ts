import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMockExam,
  advanceMockExamPart,
  ensureUser,
} from '../src/index.js';
import { mockFrqAnswerStatus } from '../src/mock-exams.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('mock FRQ answer status', () => {
  it('derives old and current grade status from the saved answer text', () => {
    expect(mockFrqAnswerStatus('  ')).toBe('unanswered');
    expect(mockFrqAnswerStatus('A saved response')).toBe('submitted');
  });
});

describe('mock exam part deadlines', () => {
  it('chains a late transition from the expired part deadline', async () => {
    vi.useFakeTimers();
    const start = new Date('2026-10-01T12:00:00.000Z');
    vi.setSystemTime(start);
    const user = await ensureUser(`mock-deadline-${crypto.randomUUID()}@test`);
    const exam = await createMockExam({
      userId: user.id,
      course: 'calculus-bc',
      length: 'full',
      questionIds: ['part-a-question'],
      minutes: 10,
      frqQuestionIds: [],
      examPlan: [
        {
          section: 'mcq',
          id: 'part-a',
          minutes: 10,
          questionIds: ['part-a-question'],
        },
        {
          section: 'mcq',
          id: 'part-b',
          minutes: 5,
          questionIds: ['part-b-question'],
        },
      ],
    });

    vi.setSystemTime(new Date('2026-10-02T12:00:00.000Z'));
    const advanced = await advanceMockExamPart(exam);
    expect(advanced?.deadlineAt).toEqual(
      new Date(start.getTime() + 15 * 60_000),
    );
  });
});
