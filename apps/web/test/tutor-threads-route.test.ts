import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { ensureUser, getDb, openThread, recordMessage } from '@ayc/db';
import { GET } from '../src/app/api/tutor/threads/route';
import {
  tutorThreadResponseSchema,
  tutorThreadsResponseSchema,
} from '../src/lib/api-schemas';

const ownerEmail = 'tutor-threads-route@e2e.test';
const otherEmail = 'tutor-threads-route-other@e2e.test';
const request = (url: string) =>
  new NextRequest(`http://127.0.0.1:8795${url}`, {
    headers: { 'x-ayc-dev-user': ownerEmail },
  });

afterEach(async () => {
  const db = await getDb();
  await db.execute(
    'delete from tutor_threads where user_id in ' +
      `(select id from users where email in ('${ownerEmail}', '${otherEmail}'))`,
  );
  await db.execute(
    `delete from users where email in ('${ownerEmail}', '${otherEmail}')`,
  );
});

describe('GET /api/tutor/threads', () => {
  it('lists only the caller’s threads and returns the selected thread history', async () => {
    const owner = await ensureUser(ownerEmail);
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
    const stranger = await ensureUser(otherEmail);
    await openThread(stranger.id, {
      course: 'biology',
      topicId: '1.1',
      mode: 'quiz',
    });

    const list = tutorThreadsResponseSchema.parse(
      await (await GET(request('/api/tutor/threads'))).json(),
    );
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
    const detail = tutorThreadResponseSchema.parse(await detailResponse.json());
    expect(detail.turns).toMatchObject([
      { role: 'user', content: 'Explain encoding.' },
      { role: 'assistant', content: 'Encoding stores information.' },
    ]);
  });
});
