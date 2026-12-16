import { afterEach, describe, expect, it } from 'vitest';
import {
  advanceReviewDue,
  dueReviewCards,
  ensureCard,
  ensureUser,
  findCard,
  getDb,
  nextDueAt,
  queueCounts,
  saveSchedule,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.flashcardProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

const where = (userId: string, questionId = 'q1') => ({
  userId,
  course: 'psychology',
  topicId: '1.1',
  questionId,
});

describe('review cards', () => {
  it('ensures one card per user and question', async () => {
    const user = await ensureUser('cards@local');
    const first = await ensureCard(where(user.id));
    const again = await ensureCard(where(user.id));
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({
      state: 'new',
      reps: 0,
      lapses: 0,
      stability: 1,
      difficulty: 5,
    });
  });

  it('finds a card without creating one', async () => {
    const user = await ensureUser('cards@local');
    expect(await findCard(user.id, 'q1')).toBeNull();
    const card = await ensureCard(where(user.id));
    expect((await findCard(user.id, 'q1'))?.id).toBe(card.id);
    expect(await findCard(user.id, 'other')).toBeNull();
  });

  it('saves a schedule and lists due cards oldest first', async () => {
    const user = await ensureUser('cards@local');
    const now = new Date('2026-03-10T12:00:00Z');
    const ids = ['early', 'late', 'future'];
    const late = await ensureCard(where(user.id, 'late'));
    const early = await ensureCard(where(user.id, 'early'));
    const future = await ensureCard(where(user.id, 'future'));
    const base = {
      state: 'review',
      stability: 2,
      difficulty: 5,
      reps: 1,
      lapses: 0,
      reviewedAt: now,
    };
    await saveSchedule({
      id: late.id,
      ...base,
      dueAt: new Date('2026-03-09T00:00:00Z'),
    });
    await saveSchedule({
      id: early.id,
      ...base,
      dueAt: new Date('2026-03-01T00:00:00Z'),
    });
    const saved = await saveSchedule({
      id: future.id,
      ...base,
      dueAt: new Date('2026-03-20T00:00:00Z'),
    });
    expect(saved.state).toBe('review');

    expect(
      (await dueReviewCards(user.id, ids, now)).map((card) => card.questionId),
    ).toEqual(['early', 'late']);
    expect(await dueReviewCards(user.id, ids, now, 1)).toHaveLength(1);
    expect(await queueCounts(user.id, ids, now)).toEqual({
      total: 3,
      due: 2,
      upcoming: 1,
    });
    expect(await nextDueAt(user.id, ids, now)).toEqual(
      new Date('2026-03-20T00:00:00Z'),
    );
  });

  it("keeps one user's queue out of another's", async () => {
    const mine = await ensureUser('mine@local');
    const theirs = await ensureUser('theirs@local');
    await ensureCard(where(mine.id));
    expect(await dueReviewCards(theirs.id, ['q1'])).toEqual([]);
    expect(await queueCounts(theirs.id, ['q1'])).toEqual({
      total: 0,
      due: 0,
      upcoming: 0,
    });
  });

  it('moves due dates back by whole days', async () => {
    const user = await ensureUser('cards@local');
    const card = await ensureCard(where(user.id));
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86_400_000);
    await saveSchedule({
      id: card.id,
      state: 'learning',
      stability: 1,
      difficulty: 6,
      reps: 1,
      lapses: 0,
      dueAt: tomorrow,
      reviewedAt: now,
    });
    expect(await dueReviewCards(user.id, ['q1'], now)).toHaveLength(0);
    expect(await advanceReviewDue(user.id, 2)).toBe(1);
    expect(await dueReviewCards(user.id, ['q1'], now)).toHaveLength(1);
  });
});
