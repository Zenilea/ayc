import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  claimMockExam,
  createMockExam,
  ensureUser,
  mockExamById,
  saveMockExamAnswer,
  topicSummaries,
} from '@ayc/db';
import { getQuestions } from '@ayc/content';
import { POST as start } from '../src/app/api/mock-exams/route';
import { POST as answer } from '../src/app/api/mock-exams/[id]/answers/route';
import { POST as submit } from '../src/app/api/mock-exams/[id]/submit/route';
import { POST as startRoute } from '../src/app/api/mock-exams/route';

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
  return {
    response,
    data: (await response.json()) as {
      id: string;
      questions: { id: string; options: { key: string }[] }[];
      answers: Record<string, string>;
      deadlineAt: string;
      serverNow: string;
    },
  };
}

describe('mock exam routes', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  it('starts and resumes one exam, autosaves answers without revealing a key, then submits', async () => {
    const user = email();
    const first = await started(user);
    expect(first.response.status).toBe(201);
    expect(first.data.questions).toHaveLength(4);
    expect(JSON.stringify(first.data)).not.toMatch(
      /rationale|"answer"|"rubric"/i,
    );
    const resumed = await started(user);
    expect(resumed.response.status).toBe(200);
    expect(resumed.data.id).toBe(first.data.id);
    const item = first.data.questions[0]!;
    const saved = await answer(
      request(`/api/mock-exams/${first.data.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
      }),
      { params: Promise.resolve({ id: first.data.id }) },
    );
    expect(saved.status).toBe(200);
    const resumedWithAnswer = await started(user);
    expect(resumedWithAnswer.data.answers[item.id]).toBe(item.options[0]!.key);
    expect(resumedWithAnswer.data.deadlineAt).toBe(first.data.deadlineAt);
    expect(Date.parse(resumedWithAnswer.data.serverNow)).toBeGreaterThan(0);
    const submitted = await submit(
      request(`/api/mock-exams/${first.data.id}/submit`, user, {}),
      { params: Promise.resolve({ id: first.data.id }) },
    );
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

  it('recovers a score from a legacy submitted exam when retried', async () => {
    const userEmail = email();
    const userRecord = await ensureUser(userEmail);
    const question = (await getQuestions('biology', '1.1')).find(
      (item) => item.kind === 'mcq' && item.answer,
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
    );
    await claimMockExam(userRecord.id, exam.id);

    const response = await submit(
      request(`/api/mock-exams/${exam.id}/submit`, userEmail, {}),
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
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(late.status).toBe(400);
    const hidden = await submit(
      request(`/api/mock-exams/${data.id}/submit`, other, {}),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(hidden.status).toBe(404);
  });

  it('claims concurrent submits once so an answered question creates one attempt', async () => {
    const user = email();
    const { data } = await started(user);
    const item = data.questions[0]!;
    const saved = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
      }),
      { params: Promise.resolve({ id: data.id }) },
    );
    expect(saved.status).toBe(200);
    const submitBoth = () =>
      submit(request(`/api/mock-exams/${data.id}/submit`, user, {}), {
        params: Promise.resolve({ id: data.id }),
      });
    const responses = await Promise.all([submitBoth(), submitBoth()]);
    expect(responses.every((response) => response.status === 200)).toBe(true);
    const userRecord = await ensureUser(user);
    expect(
      (await topicSummaries(userRecord.id, 'biology')).reduce(
        (sum, topic) => sum + topic.answered,
        0,
      ),
    ).toBe(1);
  });

  it('finalizes an expired exam during start and starts a fresh one', async () => {
    const user = email();
    const { data } = await started(user);
    const saved = await answer(
      request(`/api/mock-exams/${data.id}/answers`, user, {
        questionId: data.questions[0]!.id,
        answer: data.questions[0]!.options[0]!.key,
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
    expect(next.response.status).toBe(201);
    expect(next.data.id).not.toBe(data.id);
    expect(
      (await mockExamById(userRecord.id, data.id))?.submittedAt,
    ).toBeTruthy();
    expect(
      (await topicSummaries(userRecord.id, 'biology')).reduce(
        (sum, topic) => sum + topic.answered,
        0,
      ),
    ).toBe(1);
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
    const payload = (await first.json()) as {
      id: string;
      questions: { id: string; options: { key: string }[] }[];
      answers: Record<string, string>;
      deadlineAt: string | null;
    };
    expect(first.status).toBe(201);
    expect(payload.questions.every((q) => q.id.startsWith('biology-1.'))).toBe(
      true,
    );
    expect(payload.deadlineAt).toBeNull();
    const item = payload.questions[0]!;
    await answer(
      request(`/api/mock-exams/${payload.id}/answers`, user, {
        questionId: item.id,
        answer: item.options[0]!.key,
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
    const resumed = (await resumedResponse.json()) as typeof payload & {
      resumed: boolean;
    };
    expect(resumedResponse.status).toBe(200);
    expect(resumed.id).toBe(payload.id);
    expect(resumed.questions.map((q) => q.id)).toEqual(
      payload.questions.map((q) => q.id),
    );
    expect(resumed.answers[item.id]).toBe(item.options[0]!.key);
    expect(JSON.stringify(resumed)).not.toMatch(/rationale|"answer"|"rubric"/i);
  });
});
