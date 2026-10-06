import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ensureUser,
  getDb,
  recordAttempt,
  reserveAiBudget,
  schema,
} from '@ayc/db';
import { getQuestionBank, getCourse } from '@ayc/content';
import { POST } from './route';
import { gradeFrq, GraderConfigurationError } from '@/lib/grading';

vi.mock('@/lib/grading', () => ({
  gradeFrq: vi.fn(async () => ({
    criteria: [],
    total: 0,
    max: 0,
    summary: 'Saved response.',
    model: 'test',
  })),
  GraderConfigurationError: class extends Error {},
  GraderOutputError: class extends Error {},
  GraderUnavailableError: class extends Error {},
}));

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.frqGrades);
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
  vi.clearAllMocks();
});

describe('practice FRQ grading budget', () => {
  it('refunds the reservation when grader configuration fails', async () => {
    const userEmail = `grade-refund-${crypto.randomUUID()}@e2e.test`;
    const user = await ensureUser(userEmail);
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find((item) => item.kind === 'frq');
    expect(question).toBeTruthy();
    const attempt = await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: question!.topicId,
      questionId: question!.id,
      answer: 'A complete student response.',
    });
    vi.mocked(gradeFrq).mockRejectedValueOnce(
      new GraderConfigurationError('Grading is not configured.'),
    );
    const response = await POST(
      new NextRequest('http://localhost/api/frq-grades', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-ayc-dev-user': userEmail,
        },
        body: JSON.stringify({ attemptId: attempt.id }),
      }),
    );
    expect(response.status).toBe(503);
    const retry = await reserveAiBudget(user.id, 'grade', 40);
    expect(retry).toBe(true);
  });

  it('accepts exactly 40 of 41 concurrent grading requests', async () => {
    const userEmail = `grade-cap-${crypto.randomUUID()}@e2e.test`;
    const user = await ensureUser(userEmail);
    const course = await getCourse('biology');
    const bank = course && (await getQuestionBank(course));
    const question = bank?.all.find((item) => item.kind === 'frq');
    expect(question).toBeTruthy();

    const attempts = await Promise.all(
      Array.from({ length: 41 }, () =>
        recordAttempt({
          userId: user.id,
          course: 'biology',
          topicId: question!.topicId,
          questionId: question!.id,
          answer: 'A complete student response.',
        }),
      ),
    );
    const responses = await Promise.all(
      attempts.map((attempt) =>
        POST(
          new NextRequest('http://localhost/api/frq-grades', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-ayc-dev-user': userEmail,
            },
            body: JSON.stringify({ attemptId: attempt.id }),
          }),
        ),
      ),
    );

    expect(
      responses.filter((response) => response.status === 201),
    ).toHaveLength(40);
    expect(
      responses.filter((response) => response.status === 429),
    ).toHaveLength(1);
    const refusal = responses.find((response) => response.status === 429);
    expect(await refusal?.json()).toEqual({
      error:
        'Daily grading limit reached. It resets 24 hours after your first grading request.',
    });
  });
});
