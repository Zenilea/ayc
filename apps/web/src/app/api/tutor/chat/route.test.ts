import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { ensureUser, getDb, reserveAiBudget, schema } from '@ayc/db';
import { POST } from './route';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.tutorMessages);
  await db.delete(schema.tutorThreads);
  await db.delete(schema.users);
});

describe('tutor reply budget', () => {
  it('returns 429 when 200 replies are already reserved in the rolling window', async () => {
    const userEmail = `tutor-cap-${crypto.randomUUID()}@e2e.test`;
    const user = await ensureUser(userEmail);
    expect(await reserveAiBudget(user.id, 'tutor', 200)).toBe(true);

    const response = await POST(
      new NextRequest('http://localhost/api/tutor/chat', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-ayc-dev-user': userEmail,
        },
        body: JSON.stringify({
          course: 'biology',
          topicId: '1.1',
          mode: 'explain',
          message: 'Explain this topic.',
        }),
      }),
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error:
        'Daily tutor limit reached. It resets 24 hours after your first tutor request.',
    });
  });
});
