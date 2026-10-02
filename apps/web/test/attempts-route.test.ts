import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/attempts/route';
import { POST as flagPost } from '../src/app/api/flags/route';
import { getDb, schema } from '@ayc/db';

process.env.AYC_DATA_DIR = 'memory';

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
  answer: 'C',
  correct: true,
};

afterEach(async () => {
  delete process.env.AUTH_MODE;
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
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
    expect(stored[0]!.answer).toMatchObject({ value: 'C' });
  });

  it('keeps a free-text answer with no correctness claim', async () => {
    const response = await POST(post({ ...valid, questionId: 'psychology-1.1-q09', answer: 'My working is ...', correct: undefined }));
    expect(response.status).toBe(201);
    const db = await getDb();
    const [stored] = await db.select().from(schema.attempts);
    expect(stored!.correct).toBeNull();
  });

  it('masters a topic only after enough correct answers', async () => {
    for (const questionId of ['q01', 'q02', 'q03']) {
      await POST(post({ ...valid, questionId }));
    }
    const fourth = await POST(post({ ...valid, questionId: 'q04' }));
    expect(await fourth.json()).toMatchObject({ status: 'mastered' });
  });

  it('rejects a malformed body rather than storing it', async () => {
    for (const body of [
      { ...valid, course: 42 },
      { ...valid, topicId: '1' },
      { ...valid, topicId: 'one.one' },
      { ...valid, questionId: '' },
      { ...valid, answer: 42 },
      { ...valid, correct: 'yes' },
    ]) {
      const response = await POST(post(body));
      expect(response.status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    const db = await getDb();
    expect(await db.select().from(schema.attempts)).toEqual([]);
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