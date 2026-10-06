import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ensureUser,
  getDb,
  recordAttempt,
  saveFrqGrade,
  schema,
} from '@ayc/db';
import { POST } from '../src/app/api/frq-grades/route';

const frqId = 'psychology-1.1-q09';
function post(attemptId: string) {
  return new NextRequest('http://127.0.0.1:8790/api/frq-grades', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ attemptId }),
  });
}
async function myAttempt(
  questionId = frqId,
  answer = 'The student response contains a specific idea.',
) {
  const user = await ensureUser('dev@local');
  return recordAttempt({
    userId: user.id,
    course: 'psychology',
    topicId: '1.1',
    questionId,
    answer,
  });
}

afterEach(async () => {
  delete process.env.AUTH_MODE;
  delete process.env.AYC_OWNER_EMAIL;
  delete process.env.AYC_TUTOR_PROVIDER;
  delete process.env.AYC_TUTOR_SECRET;
  delete process.env.AYC_GRADER_PROVIDER;
  const db = await getDb();
  await db.delete(schema.frqGrades);
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

describe('POST /api/frq-grades', () => {
  it('rejects unauthorized and malformed requests', async () => {
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    expect(
      (await POST(post('00000000-0000-4000-8000-000000000001'))).status,
    ).toBe(403);
    delete process.env.AUTH_MODE;
    expect((await POST(post('nope'))).status).toBe(400);
  });

  it('does not reveal another user attempt or an MCQ attempt', async () => {
    const owner = await ensureUser('other@local');
    const privateAttempt = await recordAttempt({
      userId: owner.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: frqId,
      answer: 'Private answer text',
    });
    expect((await POST(post(privateAttempt.id))).status).toBe(404);
    const mcq = await myAttempt('psychology-1.1-q01', 'A');
    expect((await POST(post(mcq.id))).status).toBe(404);
  });

  it('returns an existing grade and stores only one row for concurrent requests', async () => {
    const user = await ensureUser('dev@local');
    const attempt = await myAttempt();
    const saved = await saveFrqGrade({
      attemptId: attempt.id,
      userId: user.id,
      model: 'mock',
      criteria: [{ awarded: 0, max: 1, feedback: 'Stored' }],
      total: 0,
      max: 1,
      summary: 'Stored summary',
    });
    process.env.AYC_TUTOR_PROVIDER = 'chatgpt';
    process.env.AYC_TUTOR_SECRET = 'test-secret';
    const existing = await POST(post(attempt.id));
    expect(existing.status).toBe(200);
    expect((await existing.json()).grade.id).toBe(saved.id);
    delete process.env.AYC_TUTOR_PROVIDER;
    delete process.env.AYC_TUTOR_SECRET;

    const fresh = await myAttempt(frqId);
    const responses = await Promise.all([
      POST(post(fresh.id)),
      POST(post(fresh.id)),
    ]);
    expect(
      responses
        .map((response) => response.status)
        .every((status) => status === 201 || status === 200),
    ).toBe(true);
    const rows = await (await getDb()).select().from(schema.frqGrades);
    expect(rows.filter((row) => row.attemptId === fresh.id)).toHaveLength(1);
  });

  it('grades successfully while the tutor uses ChatGPT', async () => {
    process.env.AYC_TUTOR_PROVIDER = 'chatgpt';
    process.env.AYC_TUTOR_SECRET = 'test-secret';
    process.env.AYC_GRADER_PROVIDER = 'mock';
    const attempt = await myAttempt();
    const response = await POST(post(attempt.id));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ grade: { model: 'mock' } });
  });

  it('enforces the rolling daily cap', async () => {
    const user = await ensureUser('dev@local');
    for (let index = 0; index < 40; index += 1) {
      const attempt = await recordAttempt({
        userId: user.id,
        course: 'psychology',
        topicId: '1.1',
        questionId: frqId,
        answer: 'Answer',
      });
      await saveFrqGrade({
        attemptId: attempt.id,
        userId: user.id,
        model: 'mock',
        criteria: [],
        total: 0,
        max: 0,
        summary: '',
      });
    }
    const current = await myAttempt();
    const response = await POST(post(current.id));
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain('40 AI grades');
  });
});
