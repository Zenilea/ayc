import { afterEach, describe, expect, it } from 'vitest';
import {
  dueCards,
  ensureUser,
  getDb,
  progressFor,
  rateCard,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.flashcardProgress);
  await db.delete(schema.users);
});

describe('flashcard progress', () => {
  it('moves good ratings up through the boxes and caps the interval at 21 days', async () => {
    const user = await ensureUser('flashcards@local');
    const now = new Date('2026-10-01T12:00:00Z');
    const intervals = [
      600_000,
      86_400_000,
      3 * 86_400_000,
      7 * 86_400_000,
      21 * 86_400_000,
      21 * 86_400_000,
    ];
    for (let index = 0; index < intervals.length; index++) {
      const row = await rateCard(user.id, 'biology', '1.1-water', 'good', now);
      expect(row.box).toBe(Math.min(index + 1, 5));
      expect(row.dueAt.getTime() - now.getTime()).toBe(intervals[index]);
    }
  });

  it('keeps the first review date while later ratings update the schedule', async () => {
    const user = await ensureUser('flashcard-first-seen@local');
    const first = new Date('2026-10-01T12:00:00Z');
    const later = new Date('2026-10-05T12:00:00Z');
    await rateCard(user.id, 'biology', '1.1-first-seen', 'good', first);
    const updated = await rateCard(
      user.id,
      'biology',
      '1.1-first-seen',
      'good',
      later,
    );

    expect(updated.reviewedAt).toEqual(later);
    expect(updated.firstReviewedAt).toEqual(first);
  });

  it('resets again ratings to box one, increments lapses, and lists due rows oldest first', async () => {
    const user = await ensureUser('flashcards@local');
    const now = new Date('2026-10-01T12:00:00Z');
    await rateCard(
      user.id,
      'biology',
      '1.1-later',
      'good',
      new Date(now.getTime() - 7 * 86_400_000),
    );
    await rateCard(
      user.id,
      'biology',
      '1.1-earlier',
      'again',
      new Date(now.getTime() - 86_400_000),
    );
    const missed = await rateCard(
      user.id,
      'biology',
      '1.1-later',
      'again',
      now,
    );
    expect(missed).toMatchObject({ box: 1, lapses: 1 });
    expect(missed.dueAt.getTime() - now.getTime()).toBe(600_000);
    expect(
      (await dueCards(user.id, 'biology', now)).map((item) => item.cardId),
    ).toEqual(['1.1-earlier']);
    expect(await dueCards(user.id, 'psychology', now)).toEqual([]);
    expect(await progressFor(user.id, 'biology', ['1.1-later'])).toHaveLength(
      1,
    );
  });
});
