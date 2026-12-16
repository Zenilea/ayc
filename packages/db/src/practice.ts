import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { attempts, topicProgress, progressStatus } from './schema.js';

/**
 * One recorded response to one question. `answer` holds the choice letter for an
 * MCQ and the student's free text for an FRQ, so `correct` is null whenever the
 * question is not self-marking: an FRQ cannot be judged without a grader.
 */
export type AttemptInput = {
  userId: string;
  course: string;
  topicId: string;
  questionId: string;
  answer: string;
  correct?: boolean | null;
  source?: 'practice' | 'tutor';
};

export async function recordAttempt(input: AttemptInput, database?: AycDb) {
  const db = database ?? (await getDb());
  const [row] = await db
    .insert(attempts)
    .values({
      userId: input.userId,
      course: input.course,
      topicId: input.topicId,
      questionId: input.questionId,
      answer: { value: input.answer },
      correct: input.correct ?? null,
      source: input.source ?? 'practice',
    })
    .returning();
  return row!;
}

export async function answeredQuestionIds(
  userId: string,
  course: string,
  database?: AycDb,
): Promise<string[]> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({ questionId: attempts.questionId })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        eq(attempts.course, course),
        eq(attempts.source, 'practice'),
      ),
    );
  return rows.map((row) => row.questionId);
}

/** Attempts saved for a selected question set, used by transaction behavior tests. */
export async function attemptsForQuestions(
  userId: string,
  questionIds: string[],
  database?: AycDb,
) {
  if (questionIds.length === 0) return [];
  const db = database ?? (await getDb());
  return db
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        inArray(attempts.questionId, questionIds),
      ),
    );
}

export type TopicSummary = {
  topicId: string;
  answered: number;
  correct: number;
  /** Correct answers only, because an FRQ attempt has `correct = null` and would skew this. */
  gradable: number;
  lastAnsweredAt: Date | null;
};

/** PGlite returns a timestamp string for aggregates, so normalise to Date at the boundary. */
function asDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  return value instanceof Date ? value : new Date(value);
}

/** Per-topic response counts for one user and course, for the progress views. */
export async function topicSummaries(
  userId: string,
  course: string,
  database?: AycDb,
): Promise<TopicSummary[]> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({
      topicId: attempts.topicId,
      answered: sql<number>`count(*)::int`,
      gradable: sql<number>`count(${attempts.correct})::int`,
      correct: sql<number>`coalesce(sum(case when ${attempts.correct} then 1 else 0 end), 0)::int`,
      lastAnsweredAt: sql<Date | null>`max(${attempts.createdAt})::timestamptz`,
    })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        eq(attempts.course, course),
        eq(attempts.source, 'practice'),
      ),
    )
    .groupBy(attempts.topicId)
    .orderBy(asc(attempts.topicId));
  return rows.map((row) => ({
    topicId: row.topicId,
    answered: Number(row.answered),
    gradable: Number(row.gradable),
    correct: Number(row.correct),
    lastAnsweredAt: asDate(row.lastAnsweredAt),
  }));
}

/**
 * Move a topic's progress forward. Any answer means "in progress"; reaching at
 * least four correct gradable answers means "mastered". Never moves backwards,
 * so replaying a topic cannot undo what the student already earned.
 */
export async function touchTopicProgress(
  userId: string,
  course: string,
  topicId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const summaries = await topicSummaries(userId, course, db);
  const summary = summaries.find((item) => item.topicId === topicId);
  const earned: (typeof progressStatus.enumValues)[number] =
    summary && summary.correct >= 4
      ? 'mastered'
      : summary && summary.answered > 0
        ? 'in_progress'
        : 'not_started';

  // Advance only. A replay that scores worse, or a deleted attempt, must not take
  // away progress the student has already earned.
  const rank: Record<(typeof progressStatus.enumValues)[number], number> = {
    not_started: 0,
    in_progress: 1,
    mastered: 2,
  };
  const [current] = await db
    .select()
    .from(topicProgress)
    .where(
      and(
        eq(topicProgress.userId, userId),
        eq(topicProgress.course, course),
        eq(topicProgress.topicId, topicId),
      ),
    )
    .limit(1);
  const next =
    current && rank[current.status] >= rank[earned] ? current.status : earned;

  const [row] = await db
    .insert(topicProgress)
    .values({ userId, course, topicId, status: next, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [
        topicProgress.userId,
        topicProgress.course,
        topicProgress.topicId,
      ],
      set: { status: next, updatedAt: new Date() },
    })
    .returning();
  return row!;
}

/**
 * The most recent attempt for each question in a topic, so a reload can restore
 * which questions are already answered and what was answered. `DISTINCT ON` gives
 * exactly one row per question rather than the whole history, which is what the
 * practice page needs.
 *
 * Timestamps come from Postgres `now()`, which has millisecond resolution, so two
 * attempts written in the same millisecond tie and `id desc` (a random uuid) picks
 * the winner. That is harmless here: either answer is a valid "latest", and the
 * page only needs to know the question has been seen.
 */
export async function latestAttempts(
  userId: string,
  course: string,
  topicId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const rows = await db.execute(sql`
    select distinct on (question_id) id, question_id, answer, correct, created_at
      from ${attempts}
     where user_id = ${userId} and course = ${course} and topic_id = ${topicId}
       and source = 'practice'
     order by question_id, created_at desc, id desc
  `);
  return rows.rows
    .map((row) => {
      const record = row as Record<string, unknown>;
      const answer = record.answer as { value?: unknown } | string | null;
      return {
        attemptId: String(record.id),
        questionId: String(record.question_id),
        answer:
          typeof answer === 'string'
            ? answer
            : typeof answer?.value === 'string'
              ? answer.value
              : '',
        correct: (record.correct ?? null) as boolean | null,
        createdAt: asDate(record.created_at as Date | string) as Date,
      };
    })
    .sort((a, b) => a.questionId.localeCompare(b.questionId));
}

/** The latest incorrect MCQ attempt for each question across all of a user's courses. */
export async function latestWrongAttempts(
  userId: string,
  questionIds?: string[],
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const rows = await db.execute(sql`
    select course, topic_id, question_id, created_at
      from (
        select distinct on (course, question_id) course, topic_id, question_id, correct, created_at
          from ${attempts}
         where user_id = ${userId} and source = 'practice'
           ${questionIds ? sql`and question_id = any(${sql.param(questionIds)}::text[])` : sql.empty()}
         order by course, question_id, created_at desc, id desc
      ) latest
     where correct = false
     order by created_at desc, course, topic_id, question_id
  `);
  return rows.rows.map((row) => {
    const record = row as Record<string, unknown>;
    return {
      course: String(record.course),
      topicId: String(record.topic_id),
      questionId: String(record.question_id),
      createdAt: asDate(record.created_at as Date | string) as Date,
    };
  });
}
export type CourseProgress = {
  started: number;
  mastered: number;
};

/**
 * How far a student has got in one course, counted from recorded answers rather
 * than from visited pages. A topic counts as started once anything has been
 * answered in it, which is the only evidence available that it was practised.
 */
export async function courseProgress(
  userId: string,
  course: string,
  database?: AycDb,
): Promise<CourseProgress> {
  const db = database ?? (await getDb());
  const [row] = await db
    .select({
      started: sql<number>`count(*)::int`,
      mastered: sql<number>`coalesce(sum(case when ${topicProgress.status} = 'mastered' then 1 else 0 end), 0)::int`,
    })
    .from(topicProgress)
    .where(
      and(
        eq(topicProgress.userId, userId),
        eq(topicProgress.course, course),
        sql`${topicProgress.status} <> 'not_started'`,
      ),
    );
  return {
    started: Number(row?.started ?? 0),
    mastered: Number(row?.mastered ?? 0),
  };
}

/** Every course the student has touched, for an overview page. */
export async function allCourseProgress(
  userId: string,
  database?: AycDb,
): Promise<Record<string, CourseProgress>> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({
      course: topicProgress.course,
      started: sql<number>`count(*)::int`,
      mastered: sql<number>`coalesce(sum(case when ${topicProgress.status} = 'mastered' then 1 else 0 end), 0)::int`,
    })
    .from(topicProgress)
    .where(
      and(
        eq(topicProgress.userId, userId),
        sql`${topicProgress.status} <> 'not_started'`,
      ),
    )
    .groupBy(topicProgress.course);
  return Object.fromEntries(
    rows.map((row) => [
      row.course,
      { started: Number(row.started), mastered: Number(row.mastered) },
    ]),
  );
}

export type RecentTopic = {
  course: string;
  topicId: string;
  lastAnsweredAt: Date;
};

/**
 * The most recently practised topics, newest first, for a "pick up where you left
 * off" link. Topics answered within the same millisecond tie on the clock, so the
 * topic id breaks the tie to keep the ordering stable across reloads.
 */
export async function recentTopics(
  userId: string,
  limit = 5,
  database?: AycDb,
): Promise<RecentTopic[]> {
  const db = database ?? (await getDb());
  const rows = await db.execute(sql`
    select distinct on (course, topic_id) course, topic_id, max(created_at) as last_answered_at
      from ${attempts}
     where user_id = ${userId}
     group by course, topic_id
     order by course, topic_id, last_answered_at desc
  `);
  return rows.rows
    .map((row) => {
      const record = row as Record<string, unknown>;
      return {
        course: String(record.course),
        topicId: String(record.topic_id),
        lastAnsweredAt: asDate(
          record.last_answered_at as Date | string,
        ) as Date,
      };
    })
    .sort(
      (a, b) =>
        b.lastAnsweredAt.getTime() - a.lastAnsweredAt.getTime() ||
        a.topicId.localeCompare(b.topicId),
    )
    .slice(0, limit);
}

/** Topics in a course where the student has answered anything, for progress rings. */
export async function startedTopicIds(
  userId: string,
  course: string,
  database?: AycDb,
): Promise<string[]> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({ topicId: topicProgress.topicId })
    .from(topicProgress)
    .where(
      and(eq(topicProgress.userId, userId), eq(topicProgress.course, course)),
    );
  return rows.map((row) => row.topicId);
}

/**
 * The latest attempt for every question a user has answered in a course, one row per
 * question. Mastery reads this: only a question's most recent answer counts, so a
 * question once missed and later answered right is mastered, and the reverse is not.
 */
export async function courseLatestAttempts(
  userId: string,
  course: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const rows = await db.execute(sql`
    select distinct on (question_id) topic_id, question_id, correct
      from ${attempts}
     where user_id = ${userId} and course = ${course}
     order by question_id, created_at desc, id desc
  `);
  return rows.rows.map((row) => {
    const record = row as Record<string, unknown>;
    return {
      topicId: String(record.topic_id),
      questionId: String(record.question_id),
      correct: (record.correct ?? null) as boolean | null,
    };
  });
}
