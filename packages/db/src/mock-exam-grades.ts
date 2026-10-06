import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { mockExams, type FrqMockGradeResult } from './schema.js';

export const FRQ_MOCK_GRADE_STALE_AFTER_MS = 180_000;

export async function saveFrqMockAnswer(
  userId: string,
  id: string,
  questionId: string,
  answer: string,
  sequence: number,
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const patch = JSON.stringify({ [questionId]: answer });
  const sequencePatch = JSON.stringify({ [questionId]: sequence });
  const [row] = await database
    .update(mockExams)
    .set({
      frqAnswers: sql`${mockExams.frqAnswers} || ${patch}::jsonb`,
      frqAnswerSequences: sql`${mockExams.frqAnswerSequences} || ${sequencePatch}::jsonb`,
    })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        eq(mockExams.section, 'frq'),
        or(
          isNull(mockExams.examPlan),
          sql`(${mockExams.examPlan} -> ${mockExams.partIndex} -> 'questionIds')
            @> ${JSON.stringify([questionId])}::jsonb`,
        ),
        isNull(mockExams.submittedAt),
        sql`coalesce((${mockExams.frqAnswerSequences} ->> ${questionId})::integer, -1) < ${sequence}`,
      ),
    )
    .returning();
  return row;
}

export async function saveFrqMockGrade(
  userId: string,
  id: string,
  questionId: string,
  pendingAt: string,
  grade: FrqMockGradeResult,
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const patch = JSON.stringify({ [questionId]: grade });
  const [row] = await database
    .update(mockExams)
    .set({ frqGrades: sql`${mockExams.frqGrades} || ${patch}::jsonb` })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        isNotNull(mockExams.submittedAt),
        sql`${mockExams.frqGrades} #>> ARRAY[${questionId}, 'status'] = 'pending'`,
        sql`${mockExams.frqGrades} #>> ARRAY[${questionId}, 'pendingAt'] = ${pendingAt}`,
      ),
    )
    .returning();
  return row;
}

/** Claims only failed or stale work; the pendingAt token fences off old workers. */
export async function claimFrqMockGradeRetry(
  userId: string,
  id: string,
  questionId: string,
  now = new Date(),
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const patch = JSON.stringify({
    [questionId]: { status: 'pending', pendingAt: now.toISOString() },
  });
  const staleBefore = new Date(now.getTime() - FRQ_MOCK_GRADE_STALE_AFTER_MS);
  const [row] = await database
    .update(mockExams)
    .set({ frqGrades: sql`${mockExams.frqGrades} || ${patch}::jsonb` })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        isNotNull(mockExams.submittedAt),
        sql`(
          ${mockExams.frqGrades} #>> ARRAY[${questionId}, 'status'] IS NULL
          OR ${mockExams.frqGrades} #>> ARRAY[${questionId}, 'status'] = 'failed'
          OR (
            ${mockExams.frqGrades} #>> ARRAY[${questionId}, 'status'] = 'pending'
            AND (${mockExams.frqGrades} #>> ARRAY[${questionId}, 'pendingAt'])::timestamptz < ${staleBefore}
          )
        )`,
      ),
    )
    .returning();
  return row;
}
