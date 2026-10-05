import { and, eq, gte, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { attempts, frqGrades } from './schema.js';

export type FrqGradeRecord = {
  attemptId: string;
  userId: string;
  model: string;
  criteria: Array<{ awarded: number; max: number; feedback: string }>;
  total: number;
  max: number;
  summary: string;
};

export async function getAttemptForUser(
  userId: string,
  attemptId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.id, attemptId)))
    .limit(1);
  return row ?? null;
}

export async function getFrqGrade(
  userId: string,
  attemptId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .select()
    .from(frqGrades)
    .where(
      and(eq(frqGrades.userId, userId), eq(frqGrades.attemptId, attemptId)),
    )
    .limit(1);
  return row ?? null;
}

/** Insert once per attempt, then return the winner if two requests race. */
export async function saveFrqGrade(input: FrqGradeRecord, database?: AycDb) {
  const db = database ?? (await getDb());
  await db
    .insert(frqGrades)
    .values(input)
    .onConflictDoNothing({ target: frqGrades.attemptId });
  const [row] = await db
    .select()
    .from(frqGrades)
    .where(
      and(
        eq(frqGrades.userId, input.userId),
        eq(frqGrades.attemptId, input.attemptId),
      ),
    )
    .limit(1);
  if (!row) throw new Error('FRQ grade was not available after saving.');
  return row;
}

export async function countFrqGradesSince(
  userId: string,
  since: Date,
  database?: AycDb,
): Promise<number> {
  const db = database ?? (await getDb());
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(frqGrades)
    .where(and(eq(frqGrades.userId, userId), gte(frqGrades.createdAt, since)));
  return Number(row?.count ?? 0);
}
