import { ensureUser } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { NextRequest } from 'next/server';

/** Records one answer; correctness is derived from the published question bank. */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }
  const value = body as Record<string, unknown>;
  if (
    typeof value.course !== 'string' ||
    typeof value.topicId !== 'string' ||
    typeof value.questionId !== 'string' ||
    typeof value.answer !== 'string'
  ) {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }

  const user = await ensureUser(await identity(request));
  try {
    const result = await recordAnswer({
      userId: user.id,
      course: value.course,
      topicId: value.topicId,
      questionId: value.questionId,
      answer: value.answer,
    });
    return Response.json(
      {
        ok: true,
        attemptId: result.attempt.id,
        status: result.progress.status,
        review: result.review,
        correct: result.correct,
        reveal: result.reveal,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AnswerRecordError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
