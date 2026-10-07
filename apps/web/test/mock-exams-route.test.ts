import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, after: vi.fn() };
});

vi.mock('@ayc/content', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ayc/content')>();
  return {
    ...actual,
    getQuestionBank: async (course: string | import('@ayc/content').Course) => {
      const bank = await actual.getQuestionBank(course);
      if (
        !bank ||
        (typeof course === 'string' ? course : course.slug) !== 'biology'
      )
        return bank;
      const fixtureTypes = [
        ['interpret-experimental', 9],
        ['interpret-experimental-graphing', 9],
        ['scientific-investigation', 4],
        ['conceptual-analysis', 4],
        ['analyze-model', 4],
        ['analyze-data', 4],
      ] as const;
      const fixtures = fixtureTypes.map(([frqType, points], index) => ({
        id: `biology-1.1-q${String(index + 90).padStart(2, '0')}`,
        topicId: '1.1',
        kind: 'frq' as const,
        frqType,
        stem: 'Practice question (a) describe the evidence.',
        rubric: [
          {
            points,
            criterion: 'Describe the evidence',
            scoringNotes: {
              acceptable: ['Uses relevant evidence.'],
              unacceptable: ['Gives no evidence.'],
            },
          },
        ],
        difficulty: 2 as const,
        source: 'generated' as const,
      }));
      const all = [...bank.all, ...fixtures];
      return {
        all,
        byId: new Map(all.map((question) => [question.id, question])),
        stimuli: bank.stimuli,
      };
    },
  };
});

import {
  createMockExam,
  ensureUser,
  mockExamById,
  saveMockExamAnswer,
  topicSummaries,
} from '@ayc/db';
import { getCourse, getQuestionBank, getQuestions } from '@ayc/content';
import { POST as start } from '../src/app/api/mock-exams/route';
import { POST as answer } from '../src/app/api/mock-exams/[id]/answers/route';
import { POST as flag } from '../src/app/api/mock-exams/[id]/flags/route';
import { POST as submit } from '../src/app/api/mock-exams/[id]/submit/route';
import { POST as startRoute } from '../src/app/api/mock-exams/route';
import { mockExamStartResponseSchema } from '../src/lib/api-schemas';
import { markMockExamSubmitted } from './helpers/mock-exams';

let sequence = 0;
const email = () => `mock-route-${++sequence}@e2e.test`;
function request(path: string, user: string, body: unknown, count = false) {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ayc-dev-user': user,
      ...(count ? { 'x-ayc-dev-mock-count': '4' } : {}),
    },
    body: JSON.stringify(body),
  });
}
async function started(user: string) {
  const response = await start(
    request(
      '/api/mock-exams',
      user,
      { course: 'biology', length: 'half' },
      true,
    ),
  );
  const payload = mockExamStartResponseSchema.parse(await response.json());
  const owner = await ensureUser(user);
  const exam = await mockExamById(owner.id, payload.id);
  const course = await getCourse('biology');
  const bank = course && (await getQuestionBank(course));
  const data = {
    id: payload.id,
    resumed: payload.resumed,
    questions: (exam?.questionIds ?? []).map((id) => {
      const question = bank?.byId.get(id);
      return {
        id,
        options:
          question?.kind === 'mcq'
            ? question.options.map(({ key }) => ({ key }))
            : [],
      };
    }),
    answers: exam?.answers ?? {},
    answerSequences: exam?.answerSequences ?? {},
    deadlineAt: exam?.deadlineAt?.toISOString() ?? '',
  };
  return { response, payload, data };
}

async function submitAllSections(user: string, id: string) {
  const params = { params: Promise.resolve({ id }) };
  const first = await submit(
    request(`/api/mock-exams/${id}/submit`, user, {
      section: 'mcq',
      partIndex: 0,
    }),
    params,
  );
  expect(first.status).toBe(200);
  const second = await submit(
    request(`/api/mock-exams/${id}/submit`, user, {
      section: 'frq',
      partIndex: 1,
    }),
    params,
  );
  expect(second.status).toBe(200);
  return second;
}

describe('mock exam routes', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it('starts and resumes one exam, autosaves answers without revealing a key, then submits', async () => {
    const user = email();
    const first = await started(user);
    expect(first.response.status, JSON.stringify(first.payload)).toBe(201);
    expect(first.payload).toEqual({ id: first.data.id, resumed: false });
    expect(first.data.questions).toHaveLength(4);
    const resumed = await started(user);
    expect(resumed.response.status).toBe(200);
    expect(resumed.data.id).toBe(first.data.id);
    const item = first.data.questions[0]!;
    const saved = await answer(
      request(`/api/mock-exams/${first.data.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
        sequence: 1,
      }),
      { params: Promise.resolve({ id: first.data.id }) },
    );
    expect(saved.status).toBe(200);
    const resumedWithAnswer = await started(user);
    expect(resumedWithAnswer.data.answers[item.id]).toBe(item.options[0]!.key);
    expect(resumedWithAnswer.data.deadlineAt).toBe(first.data.deadlineAt);
    const submitted = await submitAllSections(user, first.data.id);
    expect(submitted.status).toBe(200);
    const userRecord = await ensureUser(user);
    const row = await mockExamById(userRecord.id, first.data.id);
    expect(row?.submittedAt).toBeTruthy();
    expect(row?.correct).toBeGreaterThanOrEqual(0);
    expect(
      (await topicSummaries(userRecord.id, 'biology')).reduce(
        (sum, topic) => sum + topic.answered,
        0,
      ),
    ).toBe(1);
  });

  it('resumes the winning exam when two starts race on the same scope', async () => {
    const user = email();
    const startRequest = () =>
      request(
        '/api/mock-exams',
        user,
        { course: 'biology', length: 'half' },
        true,
      );
    const responses = await Promise.all([
      startRoute(startRequest()),
      startRoute(startRequest()),
    ]);
    const outcomes = await Promise.all(
      responses.map(async (response) => ({
        status: response.status,
        payload: mockExamStartResponseSchema.parse(await response.json()),
      })),
    );

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
      200, 201,
    ]);
    expect(new Set(outcomes.map((outcome) => outcome.payload.id)).size).toBe(1);
    expect(outcomes.map((outcome) => outcome.payload.resumed).sort()).toEqual([
      false,
      true,
    ]);
  });

  it('ignores an out-of-order stale answer save for the same question', async () => {
    const user = email();
    const { data } = await started(user);
    const item = data.questions[0]!;
    const newerKey = item.options[1]!.key;
    const olderKey = item.options[0]!.key;
    const params = { params: Promise.resolve({ id: data.id }) };

    const newer = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: item.id,
        answer: newerKey,
        sequence: 2,
      }),
      params,
    );
    const stale = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: item.id,
        answer: olderKey,
        sequence: 1,
      }),
      params,
    );

    expect(newer.status).toBe(200);
    expect(stale.status).toBe(200);
    const owner = await ensureUser(user);
    expect((await mockExamById(owner.id, data.id))?.answers[item.id]).toBe(
      newerKey,
    );
    expect(
      (await mockExamById(owner.id, data.id))?.answerSequences[item.id],
    ).toBe(2);
  });

  it('locks Section I after transition and accepts sequenced Section II text', async () => {
    const user = email();
    const { data } = await started(user);
    const mcq = data.questions[0]!;
    const firstSection = await submit(
      request(`/api/mock-exams/${data.id}/submit`, user, {
        section: 'mcq',
        partIndex: 0,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(firstSection.status).toBe(200);
    expect(await firstSection.json()).toMatchObject({ section: 'frq' });
    const lateMcq = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: mcq.id,
        answer: mcq.options[0]!.key,
        sequence: 3,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(lateMcq.status).toBe(400);

    const owner = await ensureUser(user);
    const exam = await mockExamById(owner.id, data.id);
    const frqId = exam!.frqQuestionIds[0]!;
    const frqSave = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: frqId,
        answer: 'The response explains the relevant process.',
        sequence: 1,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(frqSave.status, await frqSave.clone().text()).toBe(200);
    expect(
      (await mockExamById(owner.id, data.id))?.frqAnswers[frqId],
    ).toContain('relevant process');
  });

  it('recovers a score from a legacy submitted exam when retried', async () => {
    const userEmail = email();
    const userRecord = await ensureUser(userEmail);
    const question = (await getQuestions('biology', '1.1')).find(
      (item) => item.kind === 'mcq',
    )!;
    const exam = await createMockExam({
      userId: userRecord.id,
      course: 'biology',
      length: 'half',
      questionIds: [question.id],
      minutes: null,
    });
    await saveMockExamAnswer(
      userRecord.id,
      exam.id,
      question.id,
      question.answer!,
      1,
    );
    await markMockExamSubmitted(userRecord.id, exam.id);

    const response = await submit(
      request(`/api/mock-exams/${exam.id}/submit`, userEmail, {
        partIndex: 0,
      }),
      { params: Promise.resolve({ id: exam.id }) },
    );

    expect(response.status).toBe(200);
    expect((await mockExamById(userRecord.id, exam.id))?.correct).toBe(1);
    expect(await topicSummaries(userRecord.id, 'biology')).toEqual([]);
  });

  it('hides another user’s exam and refuses answers after the deadline grace period', async () => {
    const owner = email();
    const other = email();
    const { data } = await started(owner);
    const wrongOwner = await answer(
      request(`/api/mock-exams/${data.id}/answers`, other, {
        questionId: data.questions[0]!.id,
        answer: 'A',
        sequence: 1,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(wrongOwner.status).toBe(404);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2099-01-01T00:00:00Z'));
    const late = await answer(
      request(`/api/mock-exams/${data.id}/answers`, owner, {
        questionId: data.questions[0]!.id,
        answer: data.questions[0]!.options[0]!.key,
        sequence: 1,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(late.status).toBe(400);
    const hidden = await submit(
      request(`/api/mock-exams/${data.id}/submit`, other, { partIndex: 0 }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(hidden.status).toBe(404);
  });

  it('persists flags for the exam owner and rejects flags after submit', async () => {
    const user = email();
    const { data } = await started(user);
    const item = data.questions[0]!;
    const response = await flag(
      request(`/api/mock-exams/${data.id}/flags`, user, {
        questionId: item.id,
        flagged: true,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ flags: [item.id] });

    const owner = await ensureUser(user);
    expect((await mockExamById(owner.id, data.id))?.flags).toEqual([item.id]);
    const submitted = await submitAllSections(user, data.id);
    expect(submitted.status).toBe(200);

    const lateFlag = await flag(
      request(`/api/mock-exams/${data.id}/flags`, user, {
        questionId: item.id,
        flagged: false,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(lateFlag.status).toBe(400);
  });

  it('validates flag ids and bodies, ownership, exam state, and question membership', async () => {
    const owner = email();
    const other = email();
    const { data } = await started(owner);
    const item = data.questions[0]!;
    const params = (id: string) => ({ params: Promise.resolve({ id }) });

    const invalidId = await flag(
      request('/api/mock-exams/not-a-uuid/flags', owner, {
        questionId: item.id,
        flagged: true,
      }),
      params('not-a-uuid'),
    );
    expect(invalidId.status).toBe(400);

    const badBody = await flag(
      request(`/api/mock-exams/${data.id}/flags`, owner, {
        questionId: item.id,
        flagged: 'yes',
      }),
      params(data.id),
    );
    expect(badBody.status).toBe(400);

    const notOwner = await flag(
      request(`/api/mock-exams/${data.id}/flags`, other, {
        questionId: item.id,
        flagged: true,
      }),
      params(data.id),
    );
    expect(notOwner.status).toBe(404);

    const unknownQuestion = await flag(
      request(`/api/mock-exams/${data.id}/flags`, owner, {
        questionId: 'biology-1.1-q999',
        flagged: true,
      }),
      params(data.id),
    );
    expect(unknownQuestion.status).toBe(400);

    const success = await flag(
      request(`/api/mock-exams/${data.id}/flags`, owner, {
        questionId: item.id,
        flagged: true,
      }),
      params(data.id),
    );
    expect(success.status).toBe(200);
    expect(await success.json()).toEqual({ flags: [item.id] });

    const closed = await submitAllSections(owner, data.id);
    expect(closed.status).toBe(200);
    const closedFlag = await flag(
      request(`/api/mock-exams/${data.id}/flags`, owner, {
        questionId: item.id,
        flagged: false,
      }),
      params(data.id),
    );
    expect(closedFlag.status).toBe(400);
  });

  it('claims concurrent submits once so an answered question creates one attempt', async () => {
    const user = email();
    const { data } = await started(user);
    const item = data.questions[0]!;
    const saved = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
        sequence: 1,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(saved.status).toBe(200);
    await submit(
      request(`/api/mock-exams/${data.id}/submit`, user, {
        section: 'mcq',
        partIndex: 0,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    const submitBoth = () =>
      submit(
        request(`/api/mock-exams/${data.id}/submit`, user, {
          section: 'frq',
          partIndex: 1,
        }),
        {
          params: Promise.resolve({ id: data.id }),
        },
      );
    const responses = await Promise.all([submitBoth(), submitBoth()]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const userRecord = await ensureUser(user);
    expect(
      (await topicSummaries(userRecord.id, 'biology')).reduce(
        (sum, topic) => sum + topic.answered,
        0,
      ),
    ).toBe(1);
  });

  it('starts Section II when Section I expires during start', async () => {
    const user = email();
    const { data } = await started(user);
    const saved = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: data.questions[0]!.id,
        answer: data.questions[0]!.options[0]!.key,
        sequence: 1,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(saved.status).toBe(200);
    const userRecord = await ensureUser(user);
    const oldExam = await mockExamById(userRecord.id, data.id);
    vi.useFakeTimers();
    vi.setSystemTime(
      new Date(new Date(oldExam!.deadlineAt!).getTime() + 30_001),
    );
    const next = await started(user);
    expect(next.response.status).toBe(200);
    expect(next.data.id).toBe(data.id);
    expect((await mockExamById(userRecord.id, data.id))?.section).toBe('frq');
    expect(
      (await topicSummaries(userRecord.id, 'biology')).reduce(
        (sum, topic) => sum + topic.answered,
        0,
      ),
    ).toBe(0);
  });

  it('rejects malformed submit requests and invalid exam ids', async () => {
    const user = email();
    const malformed = await submit(
      new Request(
        'http://localhost/api/mock-exams/00000000-0000-0000-0000-000000000001/submit',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-ayc-dev-user': user,
          },
          body: '[]',
        },
      ),
      {
        params: Promise.resolve({ id: '00000000-0000-0000-0000-000000000001' }),
      },
    );
    expect(malformed.status).toBe(400);
    const invalidId = await submit(
      request('/api/mock-exams/bad/submit', user, {}),
      { params: Promise.resolve({ id: 'bad' }) },
    );
    expect(invalidId.status).toBe(400);
  });

  it('validates test scope, authorizes starts, and resumes unit tests with saved answers', async () => {
    const user = email();
    const badChallengeUnit = await startRoute(
      request('/api/mock-exams', user, {
        course: 'biology',
        kind: 'challenge',
        unit: 1,
      }),
    );
    expect(badChallengeUnit.status).toBe(400);
    const unknownUnit = await startRoute(
      request('/api/mock-exams', user, {
        course: 'biology',
        kind: 'unit',
        unit: 999,
      }),
    );
    expect(unknownUnit.status).toBe(400);
    const missingUnit = await startRoute(
      request('/api/mock-exams', user, { course: 'biology', kind: 'unit' }),
    );
    expect(missingUnit.status).toBe(400);
    vi.stubEnv('AUTH_MODE', 'locked');
    const unauthorized = await startRoute(
      request('/api/mock-exams', user, {
        course: 'biology',
        kind: 'unit',
        unit: 1,
      }),
    );
    expect(unauthorized.status).toBe(403);
    vi.stubEnv('AUTH_MODE', 'dev');
    const first = await startRoute(
      request(
        '/api/mock-exams',
        user,
        { course: 'biology', kind: 'unit', unit: 1 },
        true,
      ),
    );
    const payload = mockExamStartResponseSchema.parse(await first.json());
    expect(first.status).toBe(201);
    expect(payload.resumed).toBe(false);
    const owner = await ensureUser(user);
    const exam = await mockExamById(owner.id, payload.id);
    const bank = await getQuestionBank((await getCourse('biology'))!);
    expect(bank).toBeTruthy();
    if (!bank || !exam) return;
    const item = bank.byId.get(exam.questionIds[0]!);
    expect(item?.kind).toBe('mcq');
    if (!item || item.kind !== 'mcq') return;
    expect(item.id.startsWith('biology-1.')).toBe(true);
    expect(exam.deadlineAt).toBeNull();
    await answer(
      request(`/api/mock-exams/${payload.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
        sequence: 1,
      }),
      { params: Promise.resolve({ id: payload.id }) },
    );
    const resumedResponse = await startRoute(
      request(
        '/api/mock-exams',
        user,
        { course: 'biology', kind: 'unit', unit: 1 },
        true,
      ),
    );
    const resumed = mockExamStartResponseSchema.parse(
      await resumedResponse.json(),
    );
    expect(resumedResponse.status).toBe(200);
    expect(resumed.id).toBe(payload.id);
    expect(resumed.resumed).toBe(true);
    expect((await mockExamById(owner.id, payload.id))?.answers[item.id]).toBe(
      item.options[0]!.key,
    );
  });
});
