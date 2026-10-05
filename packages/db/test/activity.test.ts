import { afterEach, describe, expect, it } from 'vitest';
import {
  attemptsPerDay,
  ensureUser,
  getDb,
  localDayKey,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

describe('attemptsPerDay', () => {
  it('is empty with no attempts', async () => {
    const user = await ensureUser('activity-empty@local');
    expect(await attemptsPerDay(user.id)).toEqual([]);
  });

  it('buckets attempts by local day across courses, for one user only', async () => {
    const user = await ensureUser('activity@local');
    const other = await ensureUser('activity-other@local');
    const db = await getDb();
    const at = (y: number, m: number, d: number, h: number) =>
      new Date(y, m - 1, d, h, 30);
    const row = (
      userId: string,
      course: string,
      createdAt: Date,
      n: number,
    ) => ({
      userId,
      course,
      topicId: '1.1',
      questionId: `q${n}`,
      answer: 'A',
      createdAt,
    });
    await db
      .insert(schema.attempts)
      .values([
        row(user.id, 'biology', at(2026, 3, 8, 0), 1),
        row(user.id, 'psychology', at(2026, 3, 8, 23), 2),
        row(user.id, 'biology', at(2026, 3, 6, 12), 3),
        row(other.id, 'biology', at(2026, 3, 7, 12), 4),
      ]);
    expect(await attemptsPerDay(user.id)).toEqual([
      { day: '2026-03-06', count: 1 },
      { day: '2026-03-08', count: 2 },
    ]);
  });

  it('formats a local day key with zero padding', () => {
    expect(localDayKey(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});
