import { dueCards, ensureUser, isRating, nextDueAt, queueCounts } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { cardQuestion, rateCard } from '@/lib/review/queue';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** The next card to work on, with its question. Null card means the queue is empty. */
export async function GET(request: NextRequest) {
  const user = await ensureUser(await identity(request));
  const [cards, counts, next] = await Promise.all([dueCards(user.id), queueCounts(user.id), nextDueAt(user.id)]);
  const card = cards[0];
  return Response.json({
    counts,
    nextDueAt: next?.toISOString() ?? null,
    card: card ? {
      id: card.id,
      course: card.course,
      topicId: card.topicId,
      questionId: card.questionId,
      state: card.state,
      dueAt: card.dueAt?.toISOString() ?? null,
    } : null,
    question: card ? await cardQuestion(card) : null,
  });
}

/** Rate the card just worked on, and hand back whatever is next. */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const body = await request.json().catch(() => null) as { cardId?: unknown; rating?: unknown } | null;
  const cardId = typeof body?.cardId === 'string' ? body.cardId : '';
  if (!cardId || !isRating(body?.rating)) {
    return Response.json({ error: 'cardId and a valid rating are required' }, { status: 400 });
  }

  const user = await ensureUser(await identity(request));
  const cards = await dueCards(user.id, new Date(), 200);
  const card = cards.find((item) => item.id === cardId);
  // A card that is no longer due means the queue moved on under the student. Saying so
  // beats rescheduling something they cannot see.
  if (!card) return Response.json({ error: 'That card is no longer waiting' }, { status: 409 });

  const rated = await rateCard({
    id: card.id,
    row: {
      state: card.state,
      stability: card.stability,
      difficulty: card.difficulty,
      reps: card.reps,
      lapses: card.lapses,
      lastReviewedAt: card.lastReviewedAt,
    },
    rating: body.rating,
  });

  const remaining = await dueCards(user.id);
  const nextCard = remaining.find((item) => item.id !== rated.id) ?? null;
  return Response.json({
    ok: true,
    scheduledFor: rated.dueAt?.toISOString() ?? null,
    state: rated.state,
    card: nextCard ? {
      id: nextCard.id,
      course: nextCard.course,
      topicId: nextCard.topicId,
      questionId: nextCard.questionId,
    } : null,
    question: nextCard ? await cardQuestion(nextCard) : null,
    counts: await queueCounts(user.id),
  });
}