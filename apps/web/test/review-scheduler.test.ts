import { describe, expect, it } from 'vitest';
import {
  startOfLocalDayAfter,
  bucketOf,
  intervalForStability,
  newCard,
  retrievability,
  schedule,
  type Card,
} from '../src/lib/review/scheduler';

const NOW = new Date('2026-03-10T19:30:00');

function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfLocalDayAfter(to, 0).getTime() -
      startOfLocalDayAfter(from, 0).getTime()) /
      86_400_000,
  );
}

describe('the forgetting curve', () => {
  it('forgets faster when stability is lower', () => {
    expect(retrievability({ ...newCard(), stability: 1 }, 1)).toBeLessThan(
      retrievability({ ...newCard(), stability: 30 }, 1),
    );
  });

  it('forgets more over more time', () => {
    const card = { ...newCard(), stability: 10 };
    expect(retrievability(card, 1)).toBeGreaterThan(retrievability(card, 30));
  });

  it('treats a negative elapsed time as zero rather than raising recall above one', () => {
    const card = { ...newCard(), stability: 10 };
    expect(retrievability(card, -5)).toBe(1);
  });

  it('schedules longer intervals as stability grows', () => {
    expect(intervalForStability(30)).toBeGreaterThan(intervalForStability(3));
  });

  it('lands on the target retention for the interval it chose', () => {
    const card = { ...newCard(), stability: 12, state: 'review' as const };
    const interval = intervalForStability(card.stability);
    // The whole point of inverting the curve: at the scheduled interval the student
    // should still be at roughly the target probability.
    expect(retrievability(card, interval)).toBeCloseTo(0.9, 2);
  });
});

describe('scheduling a missed question', () => {
  it('brings a forgotten question back tomorrow', () => {
    const card = {
      ...newCard(),
      state: 'review' as const,
      stability: 20,
      reps: 4,
      lastReviewedAt: new Date('2026-03-01'),
    };
    const next = schedule(card, 'again', NOW);
    expect(daysBetween(NOW, next.dueAt)).toBe(1);
    expect(next.card.state).toBe('relearning');
    expect(next.card.lapses).toBe(1);
  });

  it('treats a first-time miss as learning, not a lapse', () => {
    const next = schedule(newCard(), 'again', NOW);
    expect(daysBetween(NOW, next.dueAt)).toBe(1);
    expect(next.card.state).toBe('learning');
    expect(next.card.lapses).toBe(0);
  });

  it('costs stability when forgotten', () => {
    const card = {
      ...newCard(),
      state: 'review' as const,
      stability: 20,
      reps: 2,
      lastReviewedAt: new Date('2026-03-01'),
    };
    expect(schedule(card, 'again', NOW).card.stability).toBeLessThan(
      card.stability,
    );
  });

  it('pushes a forgotten question back repeatedly until it is recalled', () => {
    let card: Card = newCard();
    let now = NOW;
    for (let round = 0; round < 3; round += 1) {
      const next = schedule(card, 'again', now);
      expect(daysBetween(now, next.dueAt)).toBe(1);
      card = next.card;
      now = next.dueAt;
    }
    // Only once it is recalled does it move out of relearning.
    expect(schedule(card, 'good', now).card.state).toBe('review');
  });
});

describe('what counts as a lapse', () => {
  it('does not count repeated misses of a question that was never recalled', () => {
    let card: Card = newCard();
    for (let round = 0; round < 3; round += 1)
      card = schedule(card, 'again', NOW).card;
    expect(card.state).toBe('learning');
    expect(card.reps).toBe(3);
    expect(card.lapses).toBe(0);
  });

  it('counts forgetting something that was recalled, once', () => {
    const recalled = schedule(
      schedule(newCard(), 'again', NOW).card,
      'good',
      NOW,
    ).card;
    expect(recalled.state).toBe('review');
    const forgotten = schedule(recalled, 'again', NOW).card;
    expect(forgotten.state).toBe('relearning');
    expect(forgotten.lapses).toBe(1);
    // Missing it again before it is recalled is the same forgetting, not a second one.
    const stillForgotten = schedule(forgotten, 'again', NOW).card;
    expect(stillForgotten.state).toBe('relearning');
    expect(stillForgotten.lapses).toBe(1);
  });
});

describe('scheduling a recalled question', () => {
  it('pushes it further out the better it went', () => {
    const card = {
      ...newCard(),
      state: 'review' as const,
      stability: 10,
      reps: 3,
      lastReviewedAt: new Date('2026-03-05'),
    };
    const again = schedule(card, 'again', NOW);
    const hard = schedule(card, 'hard', NOW);
    const good = schedule(card, 'good', NOW);
    const easy = schedule(card, 'easy', NOW);
    const span = [again, hard, good, easy].map((next) =>
      daysBetween(NOW, next.dueAt),
    );
    expect(span[0]!).toBeLessThan(span[1]!);
    expect(span[1]!).toBeLessThan(span[2]!);
    expect(span[2]!).toBeLessThan(span[3]!);
  });

  it('never schedules for today', () => {
    const card = {
      ...newCard(),
      state: 'review' as const,
      stability: 1,
      reps: 2,
      lastReviewedAt: new Date('2026-03-09'),
    };
    for (const rating of ['again', 'hard', 'good', 'easy'] as const) {
      expect(
        daysBetween(NOW, schedule(card, rating, NOW).dueAt),
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it('grows stability every time it is recalled', () => {
    let card: Card = {
      ...newCard(),
      state: 'review',
      stability: 5,
      reps: 1,
      lastReviewedAt: new Date('2026-02-01'),
    };
    for (let round = 0; round < 4; round += 1) {
      const next = schedule(card, 'good', NOW);
      expect(next.card.stability).toBeGreaterThan(card.stability);
      card = next.card;
    }
  });

  it('keeps difficulty inside 1 to 10 however it is rated', () => {
    let card: Card = newCard();
    for (const rating of [
      'easy',
      'easy',
      'easy',
      'easy',
      'easy',
      'easy',
      'easy',
      'easy',
    ] as const) {
      card = schedule(card, rating, NOW).card;
      expect(card.difficulty).toBeGreaterThanOrEqual(1);
      expect(card.difficulty).toBeLessThanOrEqual(10);
    }
    for (const rating of [
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
      'again',
    ] as const) {
      card = schedule(card, rating, NOW).card;
      expect(card.difficulty).toBeLessThanOrEqual(10);
    }
  });

  it('counts reps every time and lapses only on a post-learning miss', () => {
    const first = schedule(newCard(), 'good', NOW).card;
    expect(first.reps).toBe(1);
    expect(first.lapses).toBe(0);
    const missed = schedule(first, 'again', NOW).card;
    expect(missed.reps).toBe(2);
    expect(missed.lapses).toBe(1);
  });
});

describe('bucketing a card', () => {
  const learned = {
    ...newCard(),
    state: 'review' as const,
    reps: 3,
    stability: 10,
    difficulty: 5,
    lapses: 0,
    lastReviewedAt: new Date('2026-03-01'),
  };

  it('calls an unseen card new', () => {
    expect(bucketOf(newCard(), null, NOW)).toBe('new');
  });

  it('calls a card in relearning learning, whatever its due date says', () => {
    const relearning = { ...learned, state: 'relearning' as const };
    expect(bucketOf(relearning, new Date('2030-01-01'), NOW)).toBe('learning');
  });

  it('calls a card due today or earlier due', () => {
    expect(bucketOf(learned, new Date('2026-03-10'), NOW)).toBe('due');
    expect(bucketOf(learned, new Date('2026-03-09'), NOW)).toBe('due');
  });

  it('calls a card scheduled for later scheduled', () => {
    expect(bucketOf(learned, new Date('2026-03-20'), NOW)).toBe('scheduled');
  });

  it('treats a learned card with no due date as due, not invisible', () => {
    expect(bucketOf(learned, null, NOW)).toBe('due');
  });
});

describe('due dates', () => {
  it('lands on local midnight so tomorrow means tomorrow', () => {
    const due = startOfLocalDayAfter(new Date('2026-03-10T23:59:00'), 1);
    expect(due.getHours()).toBe(0);
    expect(due.getMinutes()).toBe(0);
    expect(daysBetween(new Date('2026-03-10T23:00:00'), due)).toBe(1);
  });

  it('never returns today', () => {
    expect(
      daysBetween(NOW, startOfLocalDayAfter(NOW, 0)),
    ).toBeGreaterThanOrEqual(1);
  });
});
