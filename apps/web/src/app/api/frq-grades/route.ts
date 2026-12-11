import {
  ensureUser,
  getAttemptForUser,
  getDb,
  getFrqGrade,
  AI_BUDGET_LIMIT_MESSAGES,
  reserveAiBudget,
  refundAiBudget,
  saveFrqGrade,
} from '@ayc/db';
import { getQuestions } from '@ayc/content';
import { identity, isAuthorized } from '@/lib/auth';
import {
  gradeFrq,
  GraderConfigurationError,
  GraderOutputError,
  GraderUnavailableError,
} from '@/lib/grading';
import { NextRequest } from 'next/server';
import { frqGradeRequestSchema } from '@/lib/api-schemas';

const ANSWER_LIMIT = 8000;
const userGradeLocks = new Map<string, Promise<void>>();

async function withUserGradeLock<T>(
  userId: string,
  action: () => Promise<T>,
): Promise<T> {
  const previous = userGradeLocks.get(userId) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  userGradeLocks.set(userId, current);
  await previous;
  try {
    return await action();
  } finally {
    release();
    if (userGradeLocks.get(userId) === current) userGradeLocks.delete(userId);
  }
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  const parsed = frqGradeRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json({ error: 'Enter a valid attempt.' }, { status: 400 });
  }

  const user = await ensureUser(await identity(request));
  const { attemptId } = parsed.data;
  const db = await getDb();
  const attempt = await getAttemptForUser(user.id, attemptId, db);
  if (!attempt)
    return Response.json(
      { error: 'That answer was not found.' },
      { status: 404 },
    );
  const answer =
    typeof attempt.answer === 'object' &&
    attempt.answer !== null &&
    'value' in attempt.answer
      ? (attempt.answer as { value?: unknown }).value
      : undefined;
  const match = /^([a-z0-9-]+)-(\d+\.\d+)-q\d+$/i.exec(attempt.questionId);
  if (
    typeof answer !== 'string' ||
    !match ||
    match[1] !== attempt.course ||
    match[2] !== attempt.topicId
  ) {
    return Response.json(
      { error: 'That answer was not found.' },
      { status: 404 },
    );
  }
  const question = (await getQuestions(attempt.course, attempt.topicId)).find(
    (item) => item.id === attempt.questionId,
  );
  if (!question || question.kind !== 'frq') {
    return Response.json(
      { error: 'That answer was not found.' },
      { status: 404 },
    );
  }
  const rubric = question.rubric;
  return withUserGradeLock(user.id, async () => {
    const existing = await getFrqGrade(user.id, attemptId, db);
    if (existing)
      return Response.json(
        { grade: existing, answerTruncated: answer.length > ANSWER_LIMIT },
        { status: 200 },
      );
    const reservedAt = new Date();
    if (!(await reserveAiBudget(user.id, 'grade', 1, reservedAt, db))) {
      return Response.json(
        { error: AI_BUDGET_LIMIT_MESSAGES.grade },
        { status: 429 },
      );
    }
    const answerTruncated = answer.length > ANSWER_LIMIT;
    try {
      const grade = await gradeFrq({
        course: attempt.course,
        stem: question.stem,
        rubric,
        answer: answer.slice(0, ANSWER_LIMIT),
      });
      const saved = await saveFrqGrade(
        { attemptId, userId: user.id, ...grade },
        db,
      );
      return Response.json({ grade: saved, answerTruncated }, { status: 201 });
    } catch (error) {
      await refundAiBudget(user.id, 'grade', reservedAt, 1, db);
      if (error instanceof GraderConfigurationError) {
        return Response.json({ error: error.message }, { status: 503 });
      }
      if (error instanceof GraderOutputError) {
        return Response.json(
          { error: 'The grader returned something unusable. Try again.' },
          { status: 502 },
        );
      }
      if (error instanceof GraderUnavailableError) {
        return Response.json(
          { error: 'The grader could not reach its AI provider. Try again.' },
          { status: 502 },
        );
      }
      throw error;
    }
  });
}
