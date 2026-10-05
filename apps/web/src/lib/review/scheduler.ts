/**
 * Spaced-repetition scheduling for the review queue.
 *
 * This is FSRS-shaped rather than a faithful FSRS port. The *scheduling* maths is the
 * real FSRS forgetting curve, so intervals expand the way they should and collapse
 * when a student is struggling. The *update* rules for stability and difficulty are
 * simplified: one anchor per rating rather than the full parameterised set. That is a
 * deliberate trade for something auditable in a codebase this size, and it is stated
 * here so nobody later mistakes it for the real algorithm.
 */

/** FSRS-4.5 constants. DECAY is negative, which is what makes the curve decay. */
const FACTOR = 19 / 81;
const DECAY = -0.5;

/** Recall probability the next interval aims for. */
const TARGET_RETENTION = 0.9;

/** Stability floor, in days. A card is never scheduled for less than this. */
const MIN_STABILITY_DAYS = 1;

// One definition of the ratings, owned by the db package that validates them.
export type Rating = 'again' | 'hard' | 'good' | 'easy';

export const CARD_STATES = ['new', 'learning', 'review', 'relearning'] as const;
export type CardState = (typeof CARD_STATES)[number];

export type Card = {
  state: CardState;
  /** Memory strength in days. */
  stability: number;
  /** How hard this item feels, 1 to 10. */
  difficulty: number;
  /** Times reviewed, successful or not. */
  reps: number;
  /** Times forgotten after having been learned. */
  lapses: number;
  lastReviewedAt: Date | null;
};

export function newCard(): Card {
  return {
    state: 'new',
    stability: MIN_STABILITY_DAYS,
    difficulty: 5,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
  };
}

/** Probability the student still remembers this card after `elapsedDays`. */
export function retrievability(card: Card, elapsedDays: number): number {
  return Math.pow(
    1 +
      (FACTOR * Math.max(0, elapsedDays)) /
        Math.max(card.stability, MIN_STABILITY_DAYS),
    DECAY,
  );
}

/**
 * How many days until this card falls to the target retention.
 *
 * Inverting R = (1 + F*t/S)^D for t gives t = (S/F) * (target^(1/D) - 1). With the
 * FSRS-4.5 constants that comes out close to the stability itself, which is the
 * point: stability is measured in days at the target retention.
 */
export function intervalForStability(
  stability: number,
  target = TARGET_RETENTION,
): number {
  const s = Math.max(stability, MIN_STABILITY_DAYS);
  return (s / FACTOR) * (Math.pow(target, 1 / DECAY) - 1);
}

/**
 * Local midnight, `days` whole days after the day of `from` (at least one). Due dates
 * are whole local days, because "come back tomorrow" has to mean tomorrow rather than
 * "tomorrow at whatever hour you happened to finish".
 */
export function startOfLocalDayAfter(from: Date, days: number): Date {
  const date = new Date(from);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + Math.max(1, Math.round(days)));
  return date;
}

export type Bucket = 'new' | 'learning' | 'due' | 'scheduled';

/**
 * Where a card stands right now. Kept as a pure function so the counts can be tested
 * without a database.
 */
export function bucketOf(
  card: Card,
  dueAt: Date | null,
  now: Date = new Date(),
): Bucket {
  if (card.reps === 0 || card.state === 'new') return 'new';
  if (card.state === 'learning' || card.state === 'relearning')
    return 'learning';
  if (!dueAt) return 'due';
  return now >= dueAt ? 'due' : 'scheduled';
}

export type NextCard = { card: Card; dueAt: Date };

/** Difficulty moves toward the rating, never past its bounds. */
function nextDifficulty(difficulty: number, rating: Rating): number {
  const delta =
    rating === 'again'
      ? 1.4
      : rating === 'hard'
        ? 0.6
        : rating === 'good'
          ? -0.2
          : -0.8;
  return Math.min(10, Math.max(1, difficulty + delta));
}

/**
 * Schedule a card after a review.
 *
 * A forgotten card comes back the next day and drops into `relearning`. That is the
 * behaviour the review queue is built around: a question you got wrong should be
 * tomorrow's question, not next month's.
 */
export function schedule(
  card: Card,
  rating: Rating,
  now: Date = new Date(),
): NextCard {
  // A lapse is forgetting something that was once recalled correctly. Merely having been
  // attempted (reps > 0) is not that: a card missed twice and never recalled has not been
  // learned, so it stays in `learning` and records no lapse. Only a card in `review` has
  // been recalled, so only a miss from there counts.
  const wasRecalled = card.state === 'review';
  const wasLearned = wasRecalled || card.state === 'relearning';
  const difficulty = nextDifficulty(card.difficulty, rating);

  if (rating === 'again') {
    // Forgetting costs stability. FSRS-6 fits this curve from data; a fixed fraction
    // is predictable and easy to reason about.
    const stability = Math.max(MIN_STABILITY_DAYS, card.stability * 0.4);
    return {
      card: {
        state: wasLearned ? 'relearning' : 'learning',
        stability,
        difficulty,
        reps: card.reps + 1,
        lapses: card.lapses + (wasRecalled ? 1 : 0),
        lastReviewedAt: now,
      },
      dueAt: startOfLocalDayAfter(now, 1),
    };
  }

  // A success grows stability. How much depends on how shaky the recall felt:
  // retrieving something you nearly forgot is weaker evidence than something solid.
  const elapsedDays = card.lastReviewedAt
    ? Math.max(0, (now.getTime() - card.lastReviewedAt.getTime()) / 86_400_000)
    : 0;
  const recalled = retrievability(card, elapsedDays);
  const effort = rating === 'easy' ? 1.9 : rating === 'good' ? 1.5 : 1.1;
  const stability = Math.max(
    MIN_STABILITY_DAYS,
    card.stability * effort * (0.6 + 0.4 * recalled),
  );

  const base = intervalForStability(stability);
  const days =
    rating === 'easy' ? base * 1.3 : rating === 'hard' ? base * 0.7 : base;

  return {
    card: {
      state: 'review',
      stability,
      difficulty,
      reps: card.reps + 1,
      lapses: card.lapses,
      lastReviewedAt: now,
    },
    dueAt: startOfLocalDayAfter(now, days),
  };
}
