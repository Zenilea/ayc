import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/attempts/route';
import { POST as flagPost } from '../src/app/api/flags/route';
import { getDb, schema } from '@ayc/db';
import { getQuestions } from '@ayc/content';

function post(body: unknown) {
  return new NextRequest('http://127.0.0.1:8790/api/attempts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function flag(body: unknown) {
  return new NextRequest('http://127.0.0.1:8790/api/flags', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const questionId = 'psychology-1.1-q01';

async function mcq(questionId: string) {
  const question = (await getQuestions('psychology', '1.1')).find(
    (item) => item.id === questionId,
  );
  if (question?.kind !== 'mcq') {
    throw new Error(`Expected ${questionId} to be an MCQ`);
  }
  return question;
}

async function valid(overrides: Record<string, unknown> = {}) {
  const question = await mcq(questionId);
  return {
    course: 'psychology',
    topicId: '1.1',
    questionId,
    answer: question.answer,
    correct: true,
    ...overrides,
  };
}

function rawPost(body: string) {
  return new NextRequest('http://127.0.0.1:8790/api/attempts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

afterEach(async () => {
  delete process.env.AUTH_MODE;
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.contentFlags);
  await db.delete(schema.users);
});

describe('POST /api/attempts', () => {
  it('records an answer and reports progress', async () => {
    const question = await mcq(questionId);
    const response = await POST(post(await valid()));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      ok: true,
      status: 'in_progress',
    });

    const db = await getDb();
    const stored = await db.select().from(schema.attempts);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      correct: true,
    });
    expect(stored[0]!.answer).toMatchObject({ value: question.answer });
  });

  it('returns the reveal for a multiple-choice answer: verdict, key and rationales', async () => {
    const question = await mcq(questionId);
    const key = question.answer;
    const wrongKey = question.options.find((option) => option.key !== key)!.key;
    const expectedRationale = question.options.find(
      (option) => option.key === key,
    )!.rationale;

    const wrong = await (
      await POST(post(await valid({ answer: wrongKey })))
    ).json();
    expect(wrong.correct).toBe(false);
    expect(wrong.reveal).toMatchObject({
      kind: 'mcq',
      correct: false,
      answer: key,
    });
    expect(Object.keys(wrong.reveal.rationales).sort()).toEqual(
      question.options.map((option) => option.key).sort(),
    );
    expect(wrong.reveal.rationales[key]).toBe(expectedRationale);

    const right = await (await POST(post(await valid({ answer: key })))).json();
    expect(right.reveal).toMatchObject({
      kind: 'mcq',
      correct: true,
      answer: key,
    });
  });

  it('returns the rubric for a free-response answer', async () => {
    const response = await POST(
      post(
        await valid({
          questionId: 'psychology-1.1-q09',
          answer: 'My working',
        }),
      ),
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.attemptId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(body.correct).toBeNull();
    expect(body.reveal.kind).toBe('frq');
    expect(body.reveal.rubric.length).toBeGreaterThan(0);
    expect(body.reveal.rubric[0]).toEqual({
      points: expect.any(Number),
      criterion: expect.any(String),
    });
  });

  it('does not reveal anything for a rejected answer', async () => {
    const response = await POST(post(await valid({ answer: 'Z' })));
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).not.toContain('rationale');
  });

  it('computes MCQ correctness from the bank and ignores the client flag', async () => {
    const question = await mcq(questionId);
    const wrongKey = question.options.find(
      (option) => option.key !== question.answer,
    )!.key;
    const response = await POST(
      post(await valid({ answer: wrongKey, correct: true })),
    );
    expect(response.status).toBe(201);
    const [stored] = await (await getDb()).select().from(schema.attempts);
    expect(stored!.correct).toBe(false);
  });

  it('keeps a free-text answer with no correctness claim', async () => {
    const response = await POST(
      post(
        await valid({
          questionId: 'psychology-1.1-q09',
          answer: 'My working is ...',
          correct: undefined,
        }),
      ),
    );
    expect(response.status).toBe(201);
    const db = await getDb();
    const [stored] = await db.select().from(schema.attempts);
    expect(stored!.correct).toBeNull();
  });

  it('masters a topic only after enough correct answers', async () => {
    const questions = await getQuestions('psychology', '1.1');
    for (const suffix of ['q01', 'q02', 'q03']) {
      const question = questions.find(
        (item) => item.id === `psychology-1.1-${suffix}`,
      );
      if (question?.kind !== 'mcq') {
        throw new Error(`Expected psychology-1.1-${suffix} to be an MCQ`);
      }
      await POST(
        post(await valid({ questionId: question.id, answer: question.answer })),
      );
    }
    const fourthQuestion = questions.find(
      (item) => item.id === 'psychology-1.1-q04',
    );
    if (fourthQuestion?.kind !== 'mcq') {
      throw new Error('Expected psychology-1.1-q04 to be an MCQ');
    }
    const fourthResponse = await POST(
      post(
        await valid({
          questionId: fourthQuestion.id,
          answer: fourthQuestion.answer,
        }),
      ),
    );
    expect(await fourthResponse.json()).toMatchObject({ status: 'mastered' });
  });

  it('rejects a malformed body rather than storing it', async () => {
    for (const body of [
      { ...(await valid()), course: 42 },
      { ...(await valid()), topicId: '1' },
      { ...(await valid()), topicId: 'one.one' },
      { ...(await valid()), questionId: '' },
      { ...(await valid()), answer: 42 },
    ]) {
      const response = await POST(post(body));
      expect(response.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    const db = await getDb();
    expect(await db.select().from(schema.attempts)).toEqual([]);
  });

  it('returns 400 for malformed JSON, empty and null bodies, and non-option answers', async () => {
    for (const request of [
      rawPost('{'),
      rawPost(''),
      rawPost('null'),
      post(await valid({ answer: 'Z' })),
    ]) {
      expect((await POST(request)).status).toBe(400);
    }
  });

  it('returns 404 for syntactically valid unknown content ids', async () => {
    expect(
      (await POST(post(await valid({ questionId: 'psychology-1.1-q99' }))))
        .status,
    ).toBe(404);
    expect(
      (
        await POST(
          post({
            ...(await valid()),
            course: 'unknown-course',
            questionId: 'unknown-course-1.1-q01',
          }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await POST(
          post(
            await valid({ topicId: '9.9', questionId: 'psychology-9.9-q01' }),
          ),
        )
      ).status,
    ).toBe(404);
  });

  it('rejects an oversized answer with 413 rather than storing it', async () => {
    const response = await POST(
      post(await valid({ answer: 'x'.repeat(20_001) })),
    );
    expect(response.status).toBe(413);
    const db = await getDb();
    expect(await db.select().from(schema.attempts)).toEqual([]);
  });

  it('refuses a request from a different Tailscale identity', async () => {
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    const response = await POST(post(await valid()));
    expect(response.status).toBe(403);
    delete process.env.AYC_OWNER_EMAIL;
  });
});

describe('POST /api/flags', () => {
  it('accepts a question report', async () => {
    const response = await flagPost(
      flag({
        course: 'psychology',
        topicId: '1.1',
        questionId: 'psychology-1.1-q01',
        reason: 'The keyed answer is wrong.',
      }),
    );
    expect(response.status).toBe(201);
    const db = await getDb();
    const [row] = await db.select().from(schema.contentFlags);
    expect(row).toMatchObject({
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      createdBy: 'dev@local',
    });
    expect(row!.youtubeId).toBeNull();
  });

  it('still accepts a video report', async () => {
    const response = await flagPost(
      flag({
        course: 'biology',
        topicId: '1.1',
        youtubeId: 'abc12345678',
        reason: 'Wrong video.',
      }),
    );
    expect(response.status).toBe(201);
  });

  it('needs a target and a reason', async () => {
    for (const body of [
      { course: 'psychology', topicId: '1.1', reason: 'No target.' },
      { course: 'psychology', topicId: '1.1', questionId: 'q1', reason: '   ' },
      {
        course: 'psychology',
        topicId: 'bad',
        questionId: 'q1',
        reason: 'Bad topic.',
      },
      {
        course: 'psychology',
        topicId: '1.1',
        questionId: 7,
        reason: 'Bad id.',
      },
    ]) {
      expect((await flagPost(flag(body))).status, JSON.stringify(body)).toBe(
        400,
      );
    }
  });
});
