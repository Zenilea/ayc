import { eq, inArray } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ensureUser,
  getDb,
  getUserThread,
  openThread,
  recentThreadsWithTitles,
  recordMessage,
  schema,
  threadHistory,
} from '../src/index.js';

const testEmails = [
  'tutor-owner@local',
  'tutor-other@local',
  'tutor-title-owner@local',
  'tutor-title-other@local',
];

afterEach(async () => {
  const db = await getDb();
  const users = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(inArray(schema.users.email, testEmails));
  const userIds = users.map((user) => user.id);
  if (!userIds.length) return;
  const threads = await db
    .select({ id: schema.tutorThreads.id })
    .from(schema.tutorThreads)
    .where(inArray(schema.tutorThreads.userId, userIds));
  const threadIds = threads.map((thread) => thread.id);
  if (threadIds.length)
    await db
      .delete(schema.tutorMessages)
      .where(inArray(schema.tutorMessages.threadId, threadIds));
  await db
    .delete(schema.tutorThreads)
    .where(inArray(schema.tutorThreads.userId, userIds));
  await db
    .delete(schema.reviewCards)
    .where(inArray(schema.reviewCards.userId, userIds));
  await db.delete(schema.users).where(inArray(schema.users.id, userIds));
});

describe('tutor threads and history', () => {
  it('loads a thread only for its owning user and returns user and assistant turns oldest first', async () => {
    const owner = await ensureUser('tutor-owner@local');
    const other = await ensureUser('tutor-other@local');
    const thread = await openThread(owner.id, {
      course: 'psychology',
      topicId: '1.1',
      mode: 'explain',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'user',
      content: 'first question',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'assistant',
      content: 'first answer',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'tool',
      content: 'audit only',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'user',
      content: 'second question',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'assistant',
      content: 'second answer',
    });

    expect(await getUserThread(thread.id, other.id)).toBeNull();
    expect((await getUserThread(thread.id, owner.id))?.id).toBe(thread.id);
    expect(
      (await threadHistory(thread.id, 3)).map(({ role, content }) => [
        role,
        content,
      ]),
    ).toEqual([
      ['assistant', 'first answer'],
      ['user', 'second question'],
      ['assistant', 'second answer'],
    ]);
  });

  it('loads recent thread titles and first user messages in one scoped query', async () => {
    const owner = await ensureUser('tutor-title-owner@local');
    const other = await ensureUser('tutor-title-other@local');
    const thread = await openThread(owner.id, {
      course: 'biology',
      topicId: '2.1',
      mode: 'explain',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'assistant',
      content: 'An assistant message is not the title.',
    });
    const openingQuestion = await recordMessage({
      threadId: thread.id,
      role: 'user',
      content: 'The opening question.',
    });
    const laterQuestion = await recordMessage({
      threadId: thread.id,
      role: 'user',
      content: 'A later question.',
    });
    const db = await getDb();
    await db
      .update(schema.tutorMessages)
      .set({ createdAt: new Date('2026-01-01T00:00:00.001Z') })
      .where(eq(schema.tutorMessages.id, openingQuestion.id));
    await db
      .update(schema.tutorMessages)
      .set({ createdAt: new Date('2026-01-01T00:00:00.002Z') })
      .where(eq(schema.tutorMessages.id, laterQuestion.id));
    await openThread(other.id, {
      course: 'psychology',
      topicId: '1.1',
      mode: 'quiz',
    });

    const recent = await recentThreadsWithTitles(owner.id, 20);
    expect(recent).toMatchObject([
      {
        id: thread.id,
        course: 'biology',
        topicId: '2.1',
        mode: 'explain',
        title: 'The opening question.',
      },
    ]);
  });
});
