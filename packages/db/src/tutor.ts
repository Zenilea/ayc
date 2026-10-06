import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { misconceptions, tutorMessages, tutorThreads } from './schema.js';

export type TutorContext = { course: string; topicId: string; mode: string };

export async function openThread(
  userId: string,
  context: TutorContext,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .insert(tutorThreads)
    .values({
      userId,
      course: context.course,
      topicId: context.topicId,
      mode: context.mode,
    })
    .returning();
  return row!;
}

export async function touchThread(threadId: string, database?: AycDb) {
  const db = database ?? (await getDb());
  const [row] = await db
    .update(tutorThreads)
    .set({ updatedAt: new Date() })
    .where(eq(tutorThreads.id, threadId))
    .returning();
  return row ?? null;
}

/** Load a thread only when it belongs to the caller. */
export async function getUserThread(
  threadId: string,
  userId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .select()
    .from(tutorThreads)
    .where(and(eq(tutorThreads.id, threadId), eq(tutorThreads.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function recordMessage(
  input: {
    threadId: string;
    role: 'user' | 'assistant' | 'tool';
    content: string;
    toolCalls?: unknown;
    toolResults?: unknown;
  },
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .insert(tutorMessages)
    .values({ ...input })
    .returning();
  return row!;
}

/**
 * Prior turns for a thread, oldest first, which is the order a model needs. Tool
 * traffic stays out of the model history, but its metadata remains available to
 * route logic such as carrying an open practice question across student turns.
 */
export async function threadHistory(
  threadId: string,
  limit = 20,
  database?: AycDb,
): Promise<
  Array<{
    role: 'user' | 'assistant';
    content: string;
    createdAt: Date;
    toolResults: unknown;
  }>
> {
  const db = database ?? (await getDb());
  const rows = await db
    .select({
      role: tutorMessages.role,
      content: tutorMessages.content,
      toolResults: tutorMessages.toolResults,
      createdAt: tutorMessages.createdAt,
    })
    .from(tutorMessages)
    .where(
      and(
        eq(tutorMessages.threadId, threadId),
        inArray(tutorMessages.role, ['user', 'assistant']),
      ),
    )
    .orderBy(asc(tutorMessages.createdAt));
  // The column is text with a check constraint, so the role is narrowed here rather
  // than leaking `string` to callers that switch on it.
  return rows.slice(-limit).map((row) => ({
    role: row.role as 'user' | 'assistant',
    content: row.content,
    toolResults: row.toolResults,
    createdAt: row.createdAt,
  }));
}

export async function recentThreads(
  userId: string,
  limit = 10,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  return db
    .select()
    .from(tutorThreads)
    .where(eq(tutorThreads.userId, userId))
    .orderBy(desc(tutorThreads.updatedAt))
    .limit(limit);
}

/** Recent thread summaries with the opening student message loaded in one query. */
export async function recentThreadsWithTitles(
  userId: string,
  limit = 10,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const result = await db.execute(sql`
    select thread.id, thread.course, thread.topic_id, thread.mode,
           thread.updated_at,
           (select message.content
              from ${tutorMessages} as message
             where message.thread_id = thread.id
               and message.role = 'user'
             order by message.created_at asc, message.id asc
             limit 1) as title
      from ${tutorThreads} as thread
     where thread.user_id = ${userId}
     order by thread.updated_at desc
     limit ${limit}
  `);

  return result.rows.map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: String(record.id),
      course: String(record.course),
      topicId: String(record.topic_id),
      mode: String(record.mode),
      updatedAt: record.updated_at as Date,
      title:
        typeof record.title === 'string' && record.title.length > 0
          ? record.title.slice(0, 72)
          : 'New tutor chat',
    };
  });
}

/**
 * What the student has flagged as a sticking point. The tutor reads this instead of
 * maintaining its own model, so it cannot drift from what the student actually said.
 */
export async function logMisconception(
  input: {
    userId: string;
    course: string;
    topicId: string;
    note: string;
  },
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db.insert(misconceptions).values(input).returning();
  return row!;
}

export async function listMisconceptions(userId: string, database?: AycDb) {
  const db = database ?? (await getDb());
  return db
    .select()
    .from(misconceptions)
    .where(eq(misconceptions.userId, userId))
    .orderBy(desc(misconceptions.createdAt));
}
