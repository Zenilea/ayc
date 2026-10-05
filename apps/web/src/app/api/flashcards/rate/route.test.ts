import { afterEach, describe, expect, it } from 'vitest';
import { ensureUser, getDb, progressFor, schema } from '@ayc/db';
import { NextRequest } from 'next/server';
import { POST } from './route';

const originalMode = process.env.AUTH_MODE;
afterEach(async () => {
  if (originalMode === undefined) delete process.env.AUTH_MODE;
  else process.env.AUTH_MODE = originalMode;
  const db = await getDb();
  await db.delete(schema.flashcardProgress);
  await db.delete(schema.users);
});

function request(body: unknown, contentType = 'application/json') {
  return new NextRequest('http://localhost/api/flashcards/rate', {
    method: 'POST',
    headers: {
      'content-type': contentType,
      'x-ayc-dev-user': 'flashcard-route@e2e.test',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/flashcards/rate', () => {
  it('returns 403 when requests are not authorized', async () => {
    process.env.AUTH_MODE = 'locked';
    expect(
      (
        await POST(
          request({ course: 'biology', cardId: '1.1-water', rating: 'good' }),
        )
      ).status,
    ).toBe(403);
  });

  it('validates JSON, course, card id, and rating', async () => {
    process.env.AUTH_MODE = 'dev';
    expect((await POST(request({}, 'text/plain'))).status).toBe(400);
    expect((await POST(request('{'))).status).toBe(400);
    expect(
      (await POST(request({ course: 'unknown', cardId: 'x', rating: 'good' })))
        .status,
    ).toBe(400);
    expect(
      (
        await POST(
          request({ course: 'biology', cardId: '1.1-unknown', rating: 'good' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          request({ course: 'biology', cardId: '1.1-water', rating: 'bad' }),
        )
      ).status,
    ).toBe(400);
  });

  it('saves a valid rating and returns the new box and due date', async () => {
    process.env.AUTH_MODE = 'dev';
    const response = await POST(
      request({ course: 'biology', cardId: '1.1-polarity', rating: 'good' }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      box: 1,
      dueAt: expect.any(String),
    });
    const user = await ensureUser('flashcard-route@e2e.test');
    const [row] = await progressFor(user.id, 'biology', ['1.1-polarity']);
    expect(row).toMatchObject({ cardId: '1.1-polarity', box: 1 });
  });
});
