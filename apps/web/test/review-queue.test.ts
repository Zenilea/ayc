import { afterEach, describe, expect, it } from 'vitest';
import { loadCourses } from '@ayc/content';
import { ensureUser, getDb, latestWrongAttempts, schema } from '@ayc/db';
import {
  loadReviewBank,
  loadReviewQueue,
  reviewAnAttempt,
} from '../src/lib/review/queue';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.reviewCards);
  await db.delete(schema.attempts);
  await db.delete(schema.users);
});

/** Answer one question wrong, which is what puts a card in the queue. */
async function missAQuestion(
  userId: string,
  questionId = 'psychology-1.1-q01',
) {
  return await reviewAnAttempt({
    userId,
    course: 'psychology',
    topicId: '1.1',
    questionId,
    correct: false,
    now: new Date('2026-03-10T14:00:00'),
  });
}

describe('a missed question comes back tomorrow', () => {
  it('skips retired cards before limiting the queue and counting mistakes', async () => {
    const user = await ensureUser('dev@local');
    const db = await getDb();
    const courses = await loadCourses();
    const now = new Date('2026-03-10T12:00:00Z');
    const base = { userId: user.id, course: 'psychology', topicId: '1.1' };
    const card = (questionId: string, hours: number) => ({
      ...base,
      questionId,
      reps: 1,
      dueAt: new Date(now.getTime() + hours * 3_600_000),
    });
    const live = 'psychology-1.1-q01';
    const future = card('psychology-1.1-q02', 2);
    await db
      .insert(schema.reviewCards)
      .values([
        ...Array.from({ length: 21 }, (_, i) =>
          card(`psychology-1.1-q${100 + i}`, -2),
        ),
        card(live, -1),
        card('psychology-1.1-q121', 1),
        future,
      ]);
    await db.insert(schema.attempts).values(
      [live, 'psychology-1.1-q100'].map((questionId) => ({
        ...base,
        questionId,
        answer: { value: 'A' },
        correct: false,
      })),
    );

    const queue = await loadReviewQueue(user.id, courses, now);
    expect(queue.questions.map(({ view }) => view.id)).toEqual([live]);
    expect(queue.counts).toEqual({ due: 1, total: 2, upcoming: 1 });
    expect(queue.next).toEqual(future.dueAt);
    const { questionIds } = await loadReviewBank(courses);
    expect(await latestWrongAttempts(user.id, questionIds)).toMatchObject([
      { questionId: live },
    ]);
    expect(await db.select().from(schema.reviewCards)).toHaveLength(24);
  });

  it('creates a card due the next day', async () => {
    const user = await ensureUser('dev@local');
    expect(await missAQuestion(user.id)).toBe('created');

    const db = await getDb();
    const [card] = await db.select().from(schema.reviewCards);
    expect(card!.questionId).toBe('psychology-1.1-q01');
    expect(card!.state).toBe('learning');
    expect(card!.reps).toBe(1);
    expect(card!.lapses).toBe(0);

    const today = new Date('2026-03-10T23:00:00');
    const tomorrow = new Date('2026-03-11T09:00:00');
    const nextWeek = new Date('2026-03-17T09:00:00');
    expect(card!.dueAt! < today).toBe(false);
    expect(card!.dueAt! < tomorrow).toBe(true);
    expect(card!.dueAt! < nextWeek).toBe(true);
  });

  it('keeps answering the same question to one card and counts the misses', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    await missAQuestion(user.id);
    await missAQuestion(user.id);

    const db = await getDb();
    const cards = await db.select().from(schema.reviewCards);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.reps).toBe(3);
    // Never recalled, so nothing was forgotten: no lapses.
    expect(cards[0]!.lapses).toBe(0);
    expect(cards[0]!.state).toBe('learning');
  });

  it('does not queue a question answered right on the first attempt', async () => {
    const user = await ensureUser('dev@local');
    const outcome = await reviewAnAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q02',
      correct: true,
      now: new Date('2026-03-10T14:00:00'),
    });
    expect(outcome).toBe('ignored');
    const db = await getDb();
    expect(await db.select().from(schema.reviewCards)).toEqual([]);
  });

  it('does queue a question that was wrong once and is right now', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    const outcome = await reviewAnAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      correct: true,
      now: new Date('2026-03-11T09:00:00'),
    });
    expect(outcome).toBe('scheduled');
    const db = await getDb();
    const [card] = await db.select().from(schema.reviewCards);
    expect(card!.state).toBe('review');
    // One lapse leaves the card weak, so it comes back soon rather than next month.
    // That is the point of the forgetting curve, and the progression is checked below.
    expect(card!.stability).toBeGreaterThan(1);
    expect(card!.dueAt! > new Date('2026-03-11T09:00:00')).toBe(true);
  });

  it('pushes a recovered question further out each time it is recalled', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);

    let now = new Date('2026-03-11T09:00:00');
    let previous = now;
    for (let round = 0; round < 4; round += 1) {
      await reviewAnAttempt({
        userId: user.id,
        course: 'psychology',
        topicId: '1.1',
        questionId: 'psychology-1.1-q01',
        correct: true,
        now,
      });
      const db = await getDb();
      const [card] = await db.select().from(schema.reviewCards);
      expect(card!.dueAt!.getTime(), `round ${round}`).toBeGreaterThan(
        previous.getTime(),
      );
      previous = card!.dueAt!;
      now = card!.dueAt!;
    }
    // After four clean recalls it is a genuinely spaced-out card.
    expect(previous.getTime()).toBeGreaterThan(
      new Date('2026-03-20T00:00:00').getTime(),
    );
  });
});
