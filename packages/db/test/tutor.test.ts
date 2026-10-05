import { afterEach, describe, expect, it } from 'vitest';
import {
  ensureUser,
  getDb,
  getUserThread,
  openThread,
  recordMessage,
  schema,
  threadHistory,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.tutorMessages);
  await db.delete(schema.tutorThreads);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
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
});
