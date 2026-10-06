import { and, asc, eq, lte } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { flashcardProgress } from './schema.js';

const intervals = [
  0,
  10 * 60_000,
  86_400_000,
  3 * 86_400_000,
  7 * 86_400_000,
  21 * 86_400_000,
];
export type FlashcardRating = 'again' | 'good';

export async function rateCard(
  userId: string,
  course: string,
  cardId: string,
  rating: FlashcardRating,
  now = new Date(),
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [previous] = await db
    .select()
    .from(flashcardProgress)
    .where(
      and(
        eq(flashcardProgress.userId, userId),
        eq(flashcardProgress.course, course),
        eq(flashcardProgress.cardId, cardId),
      ),
    )
    .limit(1);
  const box = rating === 'again' ? 1 : Math.min(5, (previous?.box ?? 0) + 1);
  const dueAt = new Date(now.getTime() + intervals[box]!);
  const lapses = (previous?.lapses ?? 0) + (rating === 'again' ? 1 : 0);
  const [row] = await db
    .insert(flashcardProgress)
    .values({
      userId,
      course,
      cardId,
      box,
      dueAt,
      reviewedAt: now,
      firstReviewedAt: now,
      lapses,
    })
    .onConflictDoUpdate({
      target: [
        flashcardProgress.userId,
        flashcardProgress.course,
        flashcardProgress.cardId,
      ],
      set: { box, dueAt, reviewedAt: now, lapses },
    })
    .returning();
  return row!;
}

export async function dueCards(
  userId: string,
  course: string,
  now = new Date(),
  limit?: number,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const query = db
    .select()
    .from(flashcardProgress)
    .where(
      and(
        eq(flashcardProgress.userId, userId),
        eq(flashcardProgress.course, course),
        lte(flashcardProgress.dueAt, now),
      ),
    )
    .orderBy(asc(flashcardProgress.dueAt), asc(flashcardProgress.cardId));
  return limit === undefined ? query : query.limit(limit);
}

export async function progressFor(
  userId: string,
  course: string,
  cardIds: string[],
  database?: AycDb,
) {
  if (cardIds.length === 0) return [];
  const db = database ?? (await getDb());
  const rows = await db
    .select()
    .from(flashcardProgress)
    .where(
      and(
        eq(flashcardProgress.userId, userId),
        eq(flashcardProgress.course, course),
      ),
    );
  const allowed = new Set(cardIds);
  return rows.filter((row) => allowed.has(row.cardId));
}
