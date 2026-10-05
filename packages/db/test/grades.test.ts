import { afterEach, describe, expect, it } from 'vitest';
import {
  countFrqGradesSince,
  ensureUser,
  getAttemptForUser,
  getDb,
  getFrqGrade,
  recordAttempt,
  saveFrqGrade,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.frqGrades);
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

describe('FRQ grades', () => {
  it('round trips a grade and scopes lookup and rolling counts to its owner', async () => {
    const user = await ensureUser('grades@local');
    const other = await ensureUser('other-grades@local');
    const attempt = await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q09',
      answer: 'Work',
    });
    const grade = await saveFrqGrade({
      attemptId: attempt.id,
      userId: user.id,
      model: 'mock',
      criteria: [{ awarded: 1, max: 2, feedback: 'Add one detail.' }],
      total: 1,
      max: 2,
      summary: 'Add a detail.',
    });
    expect(await getFrqGrade(user.id, attempt.id)).toMatchObject({
      id: grade.id,
      total: 1,
    });
    expect(await getFrqGrade(other.id, attempt.id)).toBeNull();
    expect(
      await countFrqGradesSince(user.id, new Date(Date.now() - 60_000)),
    ).toBe(1);
    expect(
      await countFrqGradesSince(other.id, new Date(Date.now() - 60_000)),
    ).toBe(0);
  });

  it('returns the stored winner on an attempt conflict', async () => {
    const user = await ensureUser('conflict-grades@local');
    const attempt = await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q09',
      answer: 'Work',
    });
    const input = {
      attemptId: attempt.id,
      userId: user.id,
      model: 'mock',
      criteria: [],
      total: 0,
      max: 0,
      summary: 'First',
    };
    const first = await saveFrqGrade(input);
    const second = await saveFrqGrade({ ...input, summary: 'Second' });
    expect(second.id).toBe(first.id);
    expect(second.summary).toBe('First');
    expect(await (await getDb()).select().from(schema.frqGrades)).toHaveLength(
      1,
    );
  });

  it('loads an attempt only for its owner', async () => {
    const user = await ensureUser('attempt-owner@local');
    const other = await ensureUser('attempt-other@local');
    const attempt = await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q09',
      answer: 'Work',
    });
    expect(await getAttemptForUser(user.id, attempt.id)).toMatchObject({
      id: attempt.id,
      userId: user.id,
    });
    expect(await getAttemptForUser(other.id, attempt.id)).toBeNull();
    expect(
      await getAttemptForUser(user.id, '00000000-0000-0000-0000-000000000000'),
    ).toBeNull();
  });
});
