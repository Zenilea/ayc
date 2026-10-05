import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/attempts/route';
import { POST as flagPost } from '../src/app/api/flags/route';
import { getDb, schema } from '@ayc/db';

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

const valid = {
  course: 'psychology',
  topicId: '1.1',
  questionId: 'psychology-1.1-q01',
  answer: 'A',
  correct: true,
};

function rawPost(body: string) {
  return new NextRequest('http://127.0.0.1:8790/api/attempts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body,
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
    const response = await POST(post(valid));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ ok: true, status: 'in_progress' });

    const db = await getDb();
    const stored = await db.select().from(schema.attempts);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ course: 'psychology', topicId: '1.1', questionId: 'psychology-1.1-q01', correct: true });
    expect(stored[0]!.answer).toMatchObject({ value: 'A' });
  });

  it('computes MCQ correctness from the bank and ignores the client flag', async () => {
    const response = await POST(post({ ...valid, answer: 'C', correct: true }));
    expect(response.status).toBe(201);
    const [stored] = await (await getDb()).select().from(schema.attempts);
    expect(stored!.correct).toBe(false);
  });

  it('keeps a free-text answer with no correctness claim', async () => {
    const response = await POST(post({ ...valid, questionId: 'psychology-1.1-q09', answer: 'My working is ...', correct: undefined }));
    expect(response.status).toBe(201);
    const db = await getDb();
    const [stored] = await db.select().from(schema.attempts);
    expect(stored!.correct).toBeNull();
  });

  it('masters a topic only after enough correct answers', async () => {
    for (const [questionId, answer] of [['q01', 'A'], ['q02', 'D'], ['q03', 'C']] as const) {
      await POST(post({ ...valid, questionId: `psychology-1.1-${questionId}`, answer }));
    }
    const fourth = await POST(post({ ...valid, questionId: 'psychology-1.1-q04', answer: 'B' }));
    expect(await fourth.json()).toMatchObject({ status: 'mastered' });
  });

  it('rejects a malformed body rather than storing it', async () => {
    for (const body of [
      { ...valid, course: 42 },
      { ...valid, topicId: '1' },
      { ...valid, topicId: 'one.one' },
      { ...valid, questionId: '' },
      { ...valid, answer: 42 },
    ]) {
      const response = await POST(post(body));
      expect(response.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    const db = await getDb();
    expect(await db.select().from(schema.attempts)).toEqual([]);
  });

  it('returns 400 for malformed JSON, empty and null bodies, and non-option answers', async () => {
    for (const request of [rawPost('{'), rawPost(''), rawPost('null'), post({ ...valid, answer: 'Z' })]) {
      expect((await POST(request)).status).toBe(400);
    }
  });

  it('returns 404 for syntactically valid unknown content ids', async () => {
    expect((await POST(post({ ...valid, questionId: 'psychology-1.1-q99' }))).status).toBe(404);
    expect((await POST(post({ ...valid, course: 'unknown-course', questionId: 'unknown-course-1.1-q01' }))).status).toBe(404);
    expect((await POST(post({ ...valid, topicId: '9.9', questionId: 'psychology-9.9-q01' }))).status).toBe(404);
  });

  it('rejects an oversized answer with 413 rather than storing it', async () => {
    const response = await POST(post({ ...valid, answer: 'x'.repeat(20_001) }));
    expect(response.status).toBe(413);
    const db = await getDb();
    expect(await db.select().from(schema.attempts)).toEqual([]);
  });

  it('refuses a request from a different Tailscale identity', async () => {
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    const response = await POST(post(valid));
    expect(response.status).toBe(403);
    delete process.env.AYC_OWNER_EMAIL;
  });
});

describe('POST /api/flags', () => {
  it('accepts a question report', async () => {
    const response = await flagPost(flag({ course: 'psychology', topicId: '1.1', questionId: 'psychology-1.1-q01', reason: 'The keyed answer is wrong.' }));
    expect(response.status).toBe(201);
    const db = await getDb();
    const [row] = await db.select().from(schema.contentFlags);
    expect(row).toMatchObject({ course: 'psychology', topicId: '1.1', questionId: 'psychology-1.1-q01', createdBy: 'dev@local' });
    expect(row!.youtubeId).toBeNull();
  });

  it('still accepts a video report', async () => {
    const response = await flagPost(flag({ course: 'biology', topicId: '1.1', youtubeId: 'abc12345678', reason: 'Wrong video.' }));
    expect(response.status).toBe(201);
  });

  it('needs a target and a reason', async () => {
    for (const body of [
      { course: 'psychology', topicId: '1.1', reason: 'No target.' },
      { course: 'psychology', topicId: '1.1', questionId: 'q1', reason: '   ' },
      { course: 'psychology', topicId: 'bad', questionId: 'q1', reason: 'Bad topic.' },
      { course: 'psychology', topicId: '1.1', questionId: 7, reason: 'Bad id.' },
    ]) {
      expect((await flagPost(flag(body))).status, JSON.stringify(body)).toBe(400);
    }
  });
});
