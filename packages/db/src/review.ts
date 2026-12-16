import { and, asc, eq, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { reviewCards } from './schema.js';

/**
 * Review queue storage.
 *
 * The scheduling maths lives in the web app, in `src/lib/review/scheduler.ts`, because
 * it is presentation-adjacent policy and belongs where it can be read and tested as
 * one small module. This file only persists what the scheduler decides.
 */

export type ReviewCard = {
  id: string;
  course: string;
  topicId: string;
  questionId: string;
  state: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  dueAt: Date | null;
  lastReviewedAt: Date | null;
};

/**
 * The card a user already has for a question, or null. Never creates one: a question
 * answered right first time must not get a queue slot (see `ensureCard`).
 */
export async function findCard(
  userId: string,
  questionId: string,
  database?: AycDb,
): Promise<ReviewCard | null> {
  const db = database ?? (await getDb());
  const [row] = await db
    .select()
    .from(reviewCards)
    .where(
      and(
        eq(reviewCards.userId, userId),
        eq(reviewCards.questionId, questionId),
      ),
    )
    .limit(1);
  return (row as ReviewCard | undefined) ?? null;
}

/**
 * Create the card for a question, or return the one that already exists. Callers
 * decide whether a card is wanted at all; this only guarantees there is at most one.
 */
export async function ensureCard(
  input: {
    userId: string;
    course: string;
    topicId: string;
    questionId: string;
  },
  database?: AycDb,
): Promise<ReviewCard> {
  const db = database ?? (await getDb());
  const [row] = await db
    .insert(reviewCards)
    .values(input)
    .onConflictDoNothing({
      target: [reviewCards.userId, reviewCards.questionId],
    })
    .returning();
  if (row) return row as ReviewCard;
  const [existing] = await db
    .select()
    .from(reviewCards)
    .where(
      and(
        eq(reviewCards.userId, input.userId),
        eq(reviewCards.questionId, input.questionId),
      ),
    )
    .limit(1);
  return existing as ReviewCard;
}

/**
 * Move a user's scheduled cards back in time by whole days. Test support only: it lets
 * an e2e run make tomorrow's card due without waiting a day.
 */
export async function advanceReviewDue(
  userId: string,
  days: number,
  database?: AycDb,
): Promise<number> {
  const db = database ?? (await getDb());
  const rows = await db
    .update(reviewCards)
    .set({
      dueAt: sql`${reviewCards.dueAt} - make_interval(days => ${days})`,
      lastReviewedAt: sql`${reviewCards.lastReviewedAt} - make_interval(days => ${days})`,
    })
    .where(
      and(
        eq(reviewCards.userId, userId),
        sql`${reviewCards.dueAt} is not null`,
      ),
    )
    .returning({ id: reviewCards.id });
  return rows.length;
}

export async function saveSchedule(
  input: {
    id: string;
    state: string;
    stability: number;
    difficulty: number;
    reps: number;
    lapses: number;
    dueAt: Date;
    reviewedAt: Date;
  },
  database?: AycDb,
): Promise<ReviewCard> {
  const db = database ?? (await getDb());
  const [row] = await db
    .update(reviewCards)
    .set({
      state: input.state,
      stability: input.stability,
      difficulty: input.difficulty,
      reps: input.reps,
      lapses: input.lapses,
      dueAt: input.dueAt,
      lastReviewedAt: input.reviewedAt,
    })
    .where(eq(reviewCards.id, input.id))
    .returning();
  return row as ReviewCard;
}

// Filter against the current bank before limiting or counting historical cards.
function activeCards(userId: string, questionIds: string[]) {
  return and(
    eq(reviewCards.userId, userId),
    sql`${reviewCards.questionId} = any(${sql.param(questionIds)}::text[])`,
  );
}

/**
 * Cards that are ready to be reviewed: due now, or never reviewed. Ordered so a card
 * due today comes before one due in a week, which is the order a student wants.
 */
export async function dueReviewCards(
  userId: string,
  questionIds: string[],
  now: Date = new Date(),
  limit = 20,
  database?: AycDb,
): Promise<ReviewCard[]> {
  const db = database ?? (await getDb());
  const rows = await db
    .select()
    .from(reviewCards)
    .where(
      and(
        activeCards(userId, questionIds),
        sql`(${reviewCards.reps} = 0 or ${reviewCards.dueAt} is null or ${reviewCards.dueAt} <= ${now})`,
      ),
    )
    .orderBy(asc(sql`coalesce(${reviewCards.dueAt}, ${reviewCards.createdAt})`))
    .limit(limit);
  return rows as ReviewCard[];
}

export type QueueCounts = { due: number; upcoming: number; total: number };

export async function queueCounts(
  userId: string,
  questionIds: string[],
  now: Date = new Date(),
  database?: AycDb,
): Promise<QueueCounts> {
  const db = database ?? (await getDb());
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      due: sql<number>`count(*) filter (where ${reviewCards.reps} = 0 or
        ${reviewCards.dueAt} is null or ${reviewCards.dueAt} <= ${now})::int`,
    })
    .from(reviewCards)
    .where(activeCards(userId, questionIds));
  return {
    total: Number(row?.total ?? 0),
    due: Number(row?.due ?? 0),
    upcoming: Number(row?.total ?? 0) - Number(row?.due ?? 0),
  };
}

/** The next day anything is due, so the queue page can say when to come back. */
export async function nextDueAt(
  userId: string,
  questionIds: string[],
  now: Date = new Date(),
  database?: AycDb,
): Promise<Date | null> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({ dueAt: reviewCards.dueAt })
    .from(reviewCards)
    .where(
      and(activeCards(userId, questionIds), sql`${reviewCards.dueAt} > ${now}`),
    )
    .orderBy(asc(reviewCards.dueAt))
    .limit(1);
  return rows[0]?.dueAt ?? null;
}
