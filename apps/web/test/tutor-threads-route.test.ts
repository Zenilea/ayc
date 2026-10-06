import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { ensureUser, getDb, openThread, recordMessage, schema } from '@ayc/db';
import { GET } from '../src/app/api/tutor/threads/route';

const request = (url: string) => new NextRequest(`http://127.0.0.1:8795${url}`);

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.tutorThreads);
  await db.delete(schema.users);
});

describe('GET /api/tutor/threads', () => {
  it('lists only the caller’s threads and returns the selected thread history', async () => {
    const owner = await ensureUser('dev@local');
    const thread = await openThread(owner.id, {
      course: 'psychology',
      topicId: '1.1',
      mode: 'explain',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'user',
      content: 'Explain encoding.',
    });
    await recordMessage({
      threadId: thread.id,
      role: 'assistant',
      content: 'Encoding stores information.',
    });
    const stranger = await ensureUser('another-threads-user@local');
    await openThread(stranger.id, {
      course: 'biology',
      topicId: '1.1',
      mode: 'quiz',
    });

    const list = (await (await GET(request('/api/tutor/threads'))).json()) as {
      threads: Array<{ id: string; title: string; course: string }>;
    };
    expect(list.threads).toEqual([
      expect.objectContaining({
        id: thread.id,
        title: 'Explain encoding.',
        course: 'psychology',
      }),
    ]);

    const detailResponse = await GET(
      request(`/api/tutor/threads?threadId=${thread.id}`),
    );
    const detail = (await detailResponse.json()) as {
      turns: Array<{ role: string; content: string }>;
    };
    expect(detail.turns).toMatchObject([
      { role: 'user', content: 'Explain encoding.' },
      { role: 'assistant', content: 'Encoding stores information.' },
    ]);
  });
});
