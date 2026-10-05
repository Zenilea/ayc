import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '../src/app/api/review/route';
import { getDb, schema } from '@ayc/db';
import { reviewAnAttempt } from '../src/lib/review/queue';
import { ensureUser } from '@ayc/db';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.reviewCards);
  await db.delete(schema.attempts);
  await db.delete(schema.users);
});

/** Answer one question wrong, which is what puts a card in the queue. */
async function missAQuestion(userId: string, questionId = 'psychology-1.1-q01') {
  return await reviewAnAttempt({
    userId,
    course: 'psychology',
    topicId: '1.1',
    questionId,
    correct: false,
    now: new Date('2026-03-10T14:00:00'),
  });
}

describe('a missed question comes back tomorrow', () => {
  it('creates a card due the next day', async () => {
    const user = await ensureUser('dev@local');
    expect(await missAQuestion(user.id)).toBe('created');

    const db = await getDb();
    const [card] = await db.select().from(schema.reviewCards);
    expect(card!.questionId).toBe('psychology-1.1-q01');
    expect(card!.state).toBe('learning');
    expect(card!.reps).toBe(1);
    expect(card!.lapses).toBe(0);

    const today = new Date('2026-03-10T23:00:00');
    const tomorrow = new Date('2026-03-11T09:00:00');
    const nextWeek = new Date('2026-03-17T09:00:00');
    expect(card!.dueAt! < today).toBe(false);
    expect(card!.dueAt! < tomorrow).toBe(true);
    expect(card!.dueAt! < nextWeek).toBe(true);
  });

  it('keeps answering the same question to one card and counts the misses', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    await missAQuestion(user.id);
    await missAQuestion(user.id);

    const db = await getDb();
    const cards = await db.select().from(schema.reviewCards);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.reps).toBe(3);
    expect(cards[0]!.lapses).toBe(2);
  });

  it('does not queue a question answered right on the first attempt', async () => {
    const user = await ensureUser('dev@local');
    const outcome = await reviewAnAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q02',
      correct: true,
      now: new Date('2026-03-10T14:00:00'),
    });
    expect(outcome).toBe('ignored');
    const db = await getDb();
    expect(await db.select().from(schema.reviewCards)).toEqual([]);
  });

  it('does queue a question that was wrong once and is right now', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    const outcome = await reviewAnAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      correct: true,
      now: new Date('2026-03-11T09:00:00'),
    });
    expect(outcome).toBe('scheduled');
    const db = await getDb();
    const [card] = await db.select().from(schema.reviewCards);
    expect(card!.state).toBe('review');
    // One lapse leaves the card weak, so it comes back soon rather than next month.
    // That is the point of the forgetting curve, and the progression is checked below.
    expect(card!.stability).toBeGreaterThan(1);
    expect(card!.dueAt! > new Date('2026-03-11T09:00:00')).toBe(true);
  });

  it('pushes a recovered question further out each time it is recalled', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);

    let now = new Date('2026-03-11T09:00:00');
    let previous = now;
    for (let round = 0; round < 4; round += 1) {
      await reviewAnAttempt({
        userId: user.id,
        course: 'psychology',
        topicId: '1.1',
        questionId: 'psychology-1.1-q01',
        correct: true,
        now,
      });
      const db = await getDb();
      const [card] = await db.select().from(schema.reviewCards);
      expect(card!.dueAt!.getTime(), `round ${round}`).toBeGreaterThan(previous.getTime());
      previous = card!.dueAt!;
      now = card!.dueAt!;
    }
    // After four clean recalls it is a genuinely spaced-out card.
    expect(previous.getTime()).toBeGreaterThan(new Date('2026-03-20T00:00:00').getTime());
  });
});

describe('GET /api/review', () => {
  it('reports an empty queue when nothing has been missed', async () => {
    const body = await (await GET(new NextRequest('http://localhost/api/review'))).json() as { card: unknown; counts: { total: number } };
    expect(body.card).toBeNull();
    expect(body.counts.total).toBe(0);
  });

  it('hands back the card with its question text', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    const body = await (await GET(new NextRequest('http://localhost/api/review'))).json() as {
      card: { questionId: string } | null;
      question: { stem: string } | null;
      counts: { due: number };
    };
    expect(body.card?.questionId).toBe('psychology-1.1-q01');
    expect(body.question?.stem.length).toBeGreaterThan(0);
    expect(body.counts.due).toBe(1);
  });
});

describe('POST /api/review', () => {
  function request(body: unknown) {
    return new NextRequest('http://127.0.0.1:8795/api/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('reschedules the card and reports when it returns', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    const cardId = (await (await GET(new NextRequest('http://localhost/api/review'))).json() as { card: { id: string } }).card.id;

    const response = await POST(request({ cardId, rating: 'good' }));
    expect(response.status).toBe(200);
    const body = await response.json() as { ok: boolean; scheduledFor: string; state: string; card: unknown };
    expect(body.ok).toBe(true);
    expect(body.state).toBe('review');
    expect(new Date(body.scheduledFor).getTime()).toBeGreaterThan(new Date('2026-03-12T00:00:00').getTime());
    // One card, now scheduled away, so the queue is empty.
    expect(body.card).toBeNull();
  });

  it('brings it back tomorrow when rated again', async () => {
    const user = await ensureUser('dev@local');
    await missAQuestion(user.id);
    const cardId = (await (await GET(new NextRequest('http://localhost/api/review'))).json() as { card: { id: string } }).card.id;

    const response = await POST(request({ cardId, rating: 'again' }));
    const body = await response.json() as { scheduledFor: string };
    const scheduled = new Date(body.scheduledFor);
    expect(scheduled.getTime()).toBeLessThan(new Date(Date.now() + 40 * 60 * 60 * 1000).getTime());
  });

  it('rejects a missing card, an unknown rating, and an unauthenticated caller', async () => {
    expect((await POST(request({ rating: 'good' }))).status).toBe(400);
    expect((await POST(request({ cardId: 'x', rating: 'brilliant' }))).status).toBe(400);

    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    try {
      expect((await POST(request({ cardId: 'x', rating: 'good' }))).status).toBe(403);
    } finally {
      delete process.env.AUTH_MODE;
      delete process.env.AYC_OWNER_EMAIL;
    }
  });

  it('says so when the card is no longer waiting, rather than rescheduling it', async () => {
    expect((await POST(request({ cardId: '00000000-0000-0000-0000-000000000000', rating: 'good' }))).status).toBe(409);
  });
});