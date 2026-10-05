import { ensureUser, getDb, recordAttempt, touchTopicProgress } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { reviewAnAttempt } from '@/lib/review/queue';
import { NextRequest } from 'next/server';

const topicIdPattern = /^\d+\.\d+$/;

/**
 * Records one answer to one question. `correct` is required for a multiple-choice
 * item and must be absent for a free-response one, because nothing has graded the
 * free text. That distinction is what keeps the correctness ratio honest later.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const body = await request.json() as {
    course?: unknown; topicId?: unknown; questionId?: unknown; answer?: unknown; correct?: unknown;
  };
  if (typeof body.course !== 'string' || !body.course
    || typeof body.topicId !== 'string' || !topicIdPattern.test(body.topicId)
    || typeof body.questionId !== 'string' || !body.questionId
    || typeof body.answer !== 'string') {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }
  if (body.correct !== undefined && body.correct !== null && typeof body.correct !== 'boolean') {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }
  if (body.answer.length > 20_000) return Response.json({ error: 'Answer too long' }, { status: 413 });

  const db = await getDb();
  // Identity is the email, so an attempt is attributed to a person without a login
  // flow. The row is created on demand the first time someone answers anything.
  const user = await ensureUser(await identity(request));
  const userId = user.id;

  const attempt = await recordAttempt({
    userId,
    course: body.course,
    topicId: body.topicId,
    questionId: body.questionId,
    answer: body.answer,
    correct: typeof body.correct === 'boolean' ? body.correct : null,
  }, db);
  const progress = await touchTopicProgress(userId, body.course, body.topicId, db);

  // A wrong answer becomes something to come back to. This must not be able to fail the
  // attempt: the answer is already saved, and losing that would be worse than a card
  // that does not get created.
  let review: 'created' | 'scheduled' | 'ignored' = 'ignored';
  if (typeof body.correct === 'boolean') {
    try {
      review = await reviewAnAttempt({
        userId,
        course: body.course,
        topicId: body.topicId,
        questionId: body.questionId,
        correct: body.correct,
        db,
      });
    } catch {
      review = 'ignored';
    }
  }

  return Response.json({
    ok: true,
    attemptId: attempt.id,
    status: progress.status,
    review,
  }, { status: 201 });
}