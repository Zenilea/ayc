import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import {
  mockExams,
  type FrqMockGrade,
  type FrqMockGradeResult,
  type MockExamKind,
} from './schema.js';

export type MockExamLength = 'full' | 'half';
export type MockExamWithPlan = Omit<
  import('./schema.js').MockExam,
  'examPlan'
> & { examPlan: NonNullable<import('./schema.js').MockExam['examPlan']> };

/** Convert pre-0015 rows into the section plan they already represented. */
export function parseMockExamPlan(
  exam: import('./schema.js').MockExam,
): MockExamWithPlan {
  if (exam.examPlan) return exam as MockExamWithPlan;
  if (exam.kind !== 'mock') return { ...exam, examPlan: [] };
  const examPlan =
    exam.section === 'frq'
      ? [
          {
            section: 'frq' as const,
            id: 'section-ii',
            minutes: exam.frqMinutes ?? 0,
            questionIds: exam.frqQuestionIds,
          },
        ]
      : [
          {
            section: 'mcq' as const,
            id: 'section-i',
            minutes: exam.deadlineAt
              ? Math.max(
                  0,
                  Math.round(
                    (exam.deadlineAt.getTime() - exam.startedAt.getTime()) /
                      60_000,
                  ),
                )
              : 0,
            questionIds: exam.questionIds,
          },
          {
            section: 'frq' as const,
            id: 'section-ii',
            minutes: exam.frqMinutes ?? 0,
            questionIds: exam.frqQuestionIds,
          },
        ];
  return { ...exam, examPlan };
}

export const FRQ_MOCK_GRADE_STALE_AFTER_MS = 180_000;
export async function activeMockExam(
  userId: string,
  course: string,
  db?: AycDb,
  scope: { kind?: MockExamKind; unit?: number } = {},
) {
  const database = db ?? (await getDb());
  const kind = scope.kind ?? 'mock';
  if (kind === 'unit' && scope.unit === undefined) return undefined;
  const [row] = await database
    .select()
    .from(mockExams)
    .where(
      and(
        eq(mockExams.userId, userId),
        eq(mockExams.course, course),
        eq(mockExams.kind, kind),
        kind === 'unit' && scope.unit !== undefined
          ? eq(mockExams.unit, scope.unit)
          : isNull(mockExams.unit),
        isNull(mockExams.submittedAt),
      ),
    )
    .orderBy(desc(mockExams.startedAt))
    .limit(1);
  return row ? parseMockExamPlan(row) : undefined;
}
export async function mockExamById(userId: string, id: string, db?: AycDb) {
  const database = db ?? (await getDb());
  const [row] = await database
    .select()
    .from(mockExams)
    .where(and(eq(mockExams.userId, userId), eq(mockExams.id, id)))
    .limit(1);
  return row ? parseMockExamPlan(row) : undefined;
}
export async function listMockExams(
  userId: string,
  course: string,
  db?: AycDb,
  kind?: MockExamKind,
) {
  const database = db ?? (await getDb());
  const rows = await database
    .select()
    .from(mockExams)
    .where(
      and(
        eq(mockExams.userId, userId),
        eq(mockExams.course, course),
        ...(kind ? [eq(mockExams.kind, kind)] : []),
      ),
    )
    .orderBy(desc(mockExams.startedAt));
  return rows.map(parseMockExamPlan);
}
export async function createMockExam(
  input: {
    userId: string;
    course: string;
    length: MockExamLength;
    questionIds: string[];
    minutes: number | null;
    frqMinutes?: number | null;
    kind?: MockExamKind;
    unit?: number | null;
    frqQuestionIds?: string[];
    examPlan?: NonNullable<import('./schema.js').MockExam['examPlan']>;
  },
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const startedAt = new Date();
  // Untimed tests use a null deadline; all expiry checks must skip these rows.
  const [row] = await database
    .insert(mockExams)
    .values({
      userId: input.userId,
      course: input.course,
      kind: input.kind ?? 'mock',
      unit: input.unit ?? null,
      length: input.length,
      questionIds: input.questionIds,
      answers: {},
      section: 'mcq',
      frqQuestionIds: input.frqQuestionIds ?? [],
      examPlan: input.examPlan ?? null,
      frqAnswers: {},
      frqAnswerSequences: {},
      frqGrades: {},
      frqMinutes: input.frqMinutes ?? null,
      total: input.questionIds.length,
      startedAt,
      deadlineAt:
        input.minutes === null
          ? null
          : new Date(startedAt.getTime() + input.minutes * 60_000),
    })
    .returning();
  return parseMockExamPlan(row!);
}

/** Atomically lock the current part and start the next part's own timer. */
export async function advanceMockExamPart(
  exam: MockExamWithPlan,
  expectedPartIndex = exam.partIndex,
  db?: AycDb,
) {
  const plan = exam.examPlan;
  if (
    expectedPartIndex !== exam.partIndex ||
    expectedPartIndex + 1 >= plan.length
  )
    return undefined;
  const database = db ?? (await getDb());
  const nextIndex = expectedPartIndex + 1;
  const next = plan[nextIndex]!;
  const deadline = new Date(Date.now() + next.minutes * 60_000);
  const [row] = await database
    .update(mockExams)
    .set({
      partIndex: nextIndex,
      section: next.section,
      ...(next.section === 'mcq'
        ? { deadlineAt: deadline }
        : { frqDeadlineAt: deadline }),
    })
    .where(
      and(
        eq(mockExams.id, exam.id),
        eq(mockExams.userId, exam.userId),
        eq(mockExams.partIndex, expectedPartIndex),
        isNull(mockExams.submittedAt),
      ),
    )
    .returning();
  return row ? parseMockExamPlan(row) : undefined;
}

/** Lock Section I and start Section II once, even when timer and click race. */
export async function startFrqSection(userId: string, id: string, db?: AycDb) {
  const database = db ?? (await getDb());
  const [exam] = await database
    .select({ frqMinutes: mockExams.frqMinutes })
    .from(mockExams)
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        eq(mockExams.kind, 'mock'),
        eq(mockExams.section, 'mcq'),
        isNull(mockExams.submittedAt),
      ),
    )
    .limit(1);
  if (!exam?.frqMinutes) return undefined;
  const [row] = await database
    .update(mockExams)
    .set({
      section: 'frq',
      frqDeadlineAt: new Date(Date.now() + exam.frqMinutes * 60_000),
    })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        eq(mockExams.kind, 'mock'),
        eq(mockExams.section, 'mcq'),
        isNull(mockExams.submittedAt),
      ),
    )
    .returning();
  return row ? parseMockExamPlan(row) : undefined;
}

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
          sql`(${mockExams.examPlan} -> ${mockExams.partIndex} -> 'questionIds') @> ${JSON.stringify([questionId])}::jsonb`,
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
export async function saveMockExamAnswer(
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
      answers: sql`${mockExams.answers} || ${patch}::jsonb`,
      answerSequences: sql`${mockExams.answerSequences} || ${sequencePatch}::jsonb`,
    })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        eq(mockExams.section, 'mcq'),
        or(
          isNull(mockExams.examPlan),
          sql`(${mockExams.examPlan} -> ${mockExams.partIndex} -> 'questionIds') @> ${JSON.stringify([questionId])}::jsonb`,
        ),
        isNull(mockExams.submittedAt),
        sql`coalesce((${mockExams.answerSequences} ->> ${questionId})::integer, -1) < ${sequence}`,
      ),
    )
    .returning();
  return row;
}

/** Persist a question flag without replacing flags written by another session. */
export async function setMockExamFlag(
  userId: string,
  id: string,
  questionId: string,
  flagged: boolean,
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const flags = flagged
    ? sql`case when ${mockExams.flags} ? ${questionId}::text then ${mockExams.flags} else ${mockExams.flags} || jsonb_build_array(${questionId}::text) end`
    : sql`${mockExams.flags} - ${questionId}::text`;
  const [row] = await database
    .update(mockExams)
    .set({ flags })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        isNull(mockExams.submittedAt),
      ),
    )
    .returning();
  return row;
}
export async function lockOpenMockExam(userId: string, id: string, db: AycDb) {
  const [row] = await db
    .select()
    .from(mockExams)
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        isNull(mockExams.submittedAt),
      ),
    )
    .for('update')
    .limit(1);
  return row ? parseMockExamPlan(row) : undefined;
}

/** Saves the result and retry tokens while closing the locked exam row. */
export async function finishLockedMockExam(
  userId: string,
  id: string,
  correct: number,
  frqQuestionIds: string[],
  pendingAt: string,
  db: AycDb,
) {
  const frqGrades: Record<string, FrqMockGrade> = Object.fromEntries(
    frqQuestionIds.map((questionId) => [
      questionId,
      { status: 'pending', pendingAt },
    ]),
  );
  const [row] = await db
    .update(mockExams)
    .set({
      submittedAt: new Date(),
      correct,
      frqGrades,
    })
    .where(
      and(
        eq(mockExams.id, id),
        eq(mockExams.userId, userId),
        isNull(mockExams.submittedAt),
      ),
    )
    .returning();
  return row ? parseMockExamPlan(row) : undefined;
}

/** Store the score after the winning submit request has recorded each answer. */
export async function saveMockExamScore(
  userId: string,
  id: string,
  correct: number,
  db?: AycDb,
) {
  const database = db ?? (await getDb());
  const [row] = await database
    .update(mockExams)
    .set({ correct })
    .where(and(eq(mockExams.id, id), eq(mockExams.userId, userId)))
    .returning();
  return row ? parseMockExamPlan(row) : undefined;
}
