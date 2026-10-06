import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  afterTasks: [] as Array<() => Promise<void> | void>,
  gradeMockFrqs: vi.fn(),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: (callback: () => Promise<void> | void) => {
      mocks.afterTasks.push(callback);
    },
  };
});

vi.mock('@/lib/mock-exam-grading', () => ({
  gradeMockFrqs: mocks.gradeMockFrqs,
}));

import {
  claimFrqMockGradeRetry,
  createMockExam,
  ensureUser,
  finishLockedMockExam,
  getDb,
  mockExamById,
  saveFrqMockGrade,
  startFrqSection,
} from '@ayc/db';
import { getCourse, getQuestionBank } from '@ayc/content';
import { POST as submit } from '../src/app/api/mock-exams/[id]/submit/route';
import { POST as retry } from '../src/app/api/mock-exams/[id]/grade/route';
import { markMockExamSubmitted } from './helpers/mock-exams';

let counter = 0;
const nextEmail = () => `mock-grade-route-${++counter}@e2e.test`;
const params = (id: string) => ({ params: Promise.resolve({ id }) });

function request(path: string, email: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ayc-dev-user': email,
    },
    body: JSON.stringify(body),
  });
}

async function makeExam(status?: 'pending' | 'failed' | 'graded') {
  const course = await getCourse('biology');
  const bank = course && (await getQuestionBank(course));
  const question = bank?.all.find((item) => item.kind === 'frq');
  expect(question).toBeTruthy();
  const email = nextEmail();
  const user = await ensureUser(email);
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
  if (status) {
    const db = await getDb();
    const pendingAt = new Date(
      Date.now() - (status === 'pending' ? 4 * 60_000 : 0),
    ).toISOString();
    await finishLockedMockExam(
      user.id,
      exam.id,
      0,
      exam.frqQuestionIds,
      pendingAt,
      db,
    );
    if (status !== 'pending') {
      await saveFrqMockGrade(
        user.id,
        exam.id,
        question!.id,
        pendingAt,
        status === 'failed'
          ? { status: 'failed', error: 'Grading failed.' }
          : {
              status: 'graded',
              criteria: [],
              total: 0,
              max: 1,
              summary: 'Complete.',
              model: 'stub',
            },
      );
    }
  }
  return { email, user, exam, question: question! };
}

describe('mock exam grade routes', () => {
  afterEach(() => {
    mocks.afterTasks.length = 0;
    mocks.gradeMockFrqs.mockReset();
  });

  it('returns after submit with pending grades and defers grading to after()', async () => {
    const { email, user, exam, question } = await makeExam();
    const response = await submit(
      request(`/api/mock-exams/${exam.id}/submit`, email, {
        section: 'frq',
        partIndex: 0,
      }),
      params(exam.id),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ submitted: true });
    expect(mocks.gradeMockFrqs).not.toHaveBeenCalled();
    expect(mocks.afterTasks).toHaveLength(1);
    expect(
      (await mockExamById(user.id, exam.id))?.frqGrades[question.id],
    ).toMatchObject({ status: 'pending', pendingAt: expect.any(String) });
  });

  it('rejects regrading an already graded response with 409', async () => {
    const { email, exam, question } = await makeExam('graded');
    const response = await retry(
      request(`/api/mock-exams/${exam.id}/grade`, email, {
        questionId: question.id,
      }),
      params(exam.id),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining('already graded'),
    });
    expect(mocks.afterTasks).toHaveLength(0);
  });

  it('allows retry when a submitted FRQ has no grade entry', async () => {
    const { email, user, exam, question } = await makeExam();
    await markMockExamSubmitted(user.id, exam.id);

    const response = await retry(
      request(`/api/mock-exams/${exam.id}/grade`, email, {
        questionId: question.id,
      }),
      params(exam.id),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ grading: true });
    expect(mocks.afterTasks).toHaveLength(1);
  });

  it('rejects a pending grade until it has been pending for three minutes', async () => {
    const { email, user, exam, question } = await makeExam('pending');
    await claimFrqMockGradeRetry(user.id, exam.id, question.id, new Date());
    const response = await retry(
      request(`/api/mock-exams/${exam.id}/grade`, email, {
        questionId: question.id,
      }),
      params(exam.id),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining('still being graded'),
    });
    expect(mocks.afterTasks).toHaveLength(0);
  });

  it.each(['failed', 'pending'] as const)(
    'allows retry for a %s grade state',
    async (status) => {
      const { email, exam, question } = await makeExam(status);
      const response = await retry(
        request(`/api/mock-exams/${exam.id}/grade`, email, {
          questionId: question.id,
        }),
        params(exam.id),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ grading: true });
      expect(mocks.afterTasks).toHaveLength(1);
    },
  );
});
