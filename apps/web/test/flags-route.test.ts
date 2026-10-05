import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as flagPost } from '../src/app/api/flags/route';
import { POST as resolvePost } from '../src/app/api/flags/resolve/route';
import { getDb, schema } from '@ayc/db';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.contentFlags);
});

function send(path: string, body: string) {
  return new NextRequest(`http://127.0.0.1:8795${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
}

const flag = (body: unknown) =>
  flagPost(
    send('/api/flags', typeof body === 'string' ? body : JSON.stringify(body)),
  );
const resolve = (body: unknown) =>
  resolvePost(
    send(
      '/api/flags/resolve',
      typeof body === 'string' ? body : JSON.stringify(body),
    ),
  );
const valid = {
  course: 'psychology',
  topicId: '1.1',
  questionId: 'psychology-1.1-q01',
  reason: 'The key looks wrong.',
};

describe('POST /api/flags validation', () => {
  it('accepts a well-formed report', async () => {
    expect((await flag(valid)).status).toBe(201);
  });

  it('answers 400, not 500, for malformed JSON and non-object bodies', async () => {
    for (const body of ['{not json', '', 'null', '[]', '"text"', '42']) {
      expect((await flag(body)).status, body).toBe(400);
    }
  });

  it('rejects empty and oversized ids', async () => {
    expect((await flag({ ...valid, questionId: '' })).status).toBe(400);
    expect((await flag({ ...valid, questionId: 'q'.repeat(201) })).status).toBe(
      400,
    );
    expect((await flag({ ...valid, questionId: 'q'.repeat(200) })).status).toBe(
      201,
    );
    expect(
      (await flag({ ...valid, questionId: undefined, youtubeId: '' })).status,
    ).toBe(400);
    expect((await flag({ ...valid, course: 'c'.repeat(201) })).status).toBe(
      400,
    );
  });

  it('caps the reason at 2,000 characters', async () => {
    expect((await flag({ ...valid, reason: 'r'.repeat(2001) })).status).toBe(
      400,
    );
    expect((await flag({ ...valid, reason: 'r'.repeat(2000) })).status).toBe(
      201,
    );
    expect((await flag({ ...valid, reason: '   ' })).status).toBe(400);
  });
});

describe('POST /api/flags/resolve validation', () => {
  it('answers 400 for malformed JSON, non-objects and bad ids', async () => {
    for (const body of [
      '{oops',
      'null',
      '[]',
      '{}',
      '{"flagId":""}',
      '{"flagId":"nope"}',
    ]) {
      expect((await resolve(body)).status, body).toBe(400);
    }
  });

  it('answers 404 for a well-formed id that matches nothing', async () => {
    expect(
      (await resolve({ flagId: '00000000-0000-0000-0000-000000000000' }))
        .status,
    ).toBe(404);
  });
});
