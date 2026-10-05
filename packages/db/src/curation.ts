import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { contentFlags, curationQueue } from './schema.js';

export type VideoSource = 'api' | 'playlist' | 'manual';
export type VideoPayload = {
  youtubeId: string;
  startSeconds?: number;
  channelHint?: string;
  source: VideoSource;
  note?: string;
  query?: string;
};
export type QueueStatus = 'pending' | 'approved' | 'rejected';

export async function enqueueVideo(
  input: {
    course: string;
    topicId: string;
    payload: VideoPayload;
    status?: QueueStatus;
    decidedBy?: string;
  },
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [inserted] = await db
    .insert(curationQueue)
    .values({
      course: input.course,
      topicId: input.topicId,
      kind: 'video',
      payload: input.payload,
      status: input.status ?? 'pending',
      decidedAt: input.status && input.status !== 'pending' ? new Date() : null,
      decidedBy:
        input.status && input.status !== 'pending'
          ? (input.decidedBy ?? 'manual')
          : null,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) return inserted;
  const [match] = await db
    .select()
    .from(curationQueue)
    .where(
      and(
        eq(curationQueue.course, input.course),
        eq(curationQueue.topicId, input.topicId),
        eq(curationQueue.kind, 'video'),
        sql`${curationQueue.payload}->>'youtubeId' = ${input.payload.youtubeId}`,
      ),
    )
    .limit(1);
  if (!match) throw new Error('Video candidate could not be enqueued');
  return match;
}

export async function listQueue(
  options: { course?: string; status?: QueueStatus } = {},
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const predicates = [eq(curationQueue.kind, 'video')];
  if (options.course) predicates.push(eq(curationQueue.course, options.course));
  if (options.status) predicates.push(eq(curationQueue.status, options.status));
  return db
    .select()
    .from(curationQueue)
    .where(and(...predicates))
    .orderBy(desc(curationQueue.createdAt));
}

export async function decide(
  id: string,
  status: Exclude<QueueStatus, 'pending'>,
  by: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .update(curationQueue)
    .set({ status, decidedAt: new Date(), decidedBy: by })
    .where(eq(curationQueue.id, id))
    .returning();
  return row;
}

export async function approvedVideos(
  course: string,
  topicId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const candidates = await db
    .select()
    .from(curationQueue)
    .where(
      and(
        eq(curationQueue.course, course),
        eq(curationQueue.topicId, topicId),
        eq(curationQueue.kind, 'video'),
        eq(curationQueue.status, 'approved'),
      ),
    );
  const flags = await db
    .select({ youtubeId: contentFlags.youtubeId })
    .from(contentFlags)
    .where(
      and(
        eq(contentFlags.course, course),
        eq(contentFlags.topicId, topicId),
        isNull(contentFlags.resolvedAt),
      ),
    );
  const flagged = new Set(
    flags.flatMap((flag) => (flag.youtubeId ? [flag.youtubeId] : [])),
  );
  return candidates.filter(
    (candidate) => !flagged.has(candidate.payload.youtubeId),
  );
}

export async function blockedVideoIds(
  course: string,
  topicId: string,
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [rejected, flags] = await Promise.all([
    db
      .select({ payload: curationQueue.payload })
      .from(curationQueue)
      .where(
        and(
          eq(curationQueue.course, course),
          eq(curationQueue.topicId, topicId),
          eq(curationQueue.kind, 'video'),
          eq(curationQueue.status, 'rejected'),
        ),
      ),
    db
      .select({ youtubeId: contentFlags.youtubeId })
      .from(contentFlags)
      .where(
        and(
          eq(contentFlags.course, course),
          eq(contentFlags.topicId, topicId),
          isNull(contentFlags.resolvedAt),
        ),
      ),
  ]);
  return new Set([
    ...rejected.map((row) => row.payload.youtubeId),
    ...flags.flatMap((flag) => (flag.youtubeId ? [flag.youtubeId] : [])),
  ]);
}

export async function flagContent(
  input: {
    course: string;
    topicId: string;
    questionId?: string | null;
    youtubeId?: string | null;
    reason: string;
    createdBy: string;
  },
  database?: AycDb,
) {
  const db = database ?? (await getDb());
  const [row] = await db
    .insert(contentFlags)
    .values({
      ...input,
      questionId: input.questionId ?? null,
      youtubeId: input.youtubeId ?? null,
    })
    .returning();
  return row!;
}

/**
 * Open reports against questions, newest first, so the owner can see what a
 * student said is wrong. Resolved reports are excluded because a fix is a commit,
 * and the commit is the record; re-opening is done by editing the question rather
 * than by un-resolving here.
 */
export async function openQuestionFlags(course?: string, database?: AycDb) {
  const db = database ?? (await getDb());
  const conditions = [
    isNull(contentFlags.resolvedAt),
    isNotNull(contentFlags.questionId),
  ];
  return db
    .select()
    .from(contentFlags)
    .where(
      course
        ? and(...conditions, eq(contentFlags.course, course))
        : and(...conditions),
    )
    .orderBy(desc(contentFlags.createdAt));
}

export async function resolveFlag(id: string, database?: AycDb) {
  const db = database ?? (await getDb());
  const [row] = await db
    .update(contentFlags)
    .set({ resolvedAt: new Date() })
    .where(eq(contentFlags.id, id))
    .returning();
  return row ?? null;
}
