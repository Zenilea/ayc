import { ensureUser } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { NextRequest } from 'next/server';
import { attemptRequestSchema, attemptResponseSchema } from '@/lib/api-schemas';

/** Records one answer; correctness is derived from the published question bank. */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const parsed = attemptRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json({ error: 'Invalid attempt' }, { status: 400 });
  }
  const value = parsed.data;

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
      attemptResponseSchema.parse({
        ok: true,
        attemptId: result.attempt.id,
        status: result.progress?.status ?? 'not_started',
        review: result.review,
        correct: result.correct,
        reveal: result.reveal,
      }),
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AnswerRecordError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
