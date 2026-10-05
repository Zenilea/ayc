import {
  countFrqGradesSince,
  ensureUser,
  getAttemptForUser,
  getDb,
  getFrqGrade,
  saveFrqGrade,
} from '@ayc/db';
import { getQuestions } from '@ayc/content';
import { identity, isAuthorized } from '@/lib/auth';
import {
  gradeFrq,
  GraderOutputError,
  GraderUnavailableError,
  GradingProviderUnsupportedError,
} from '@/lib/grading';
import { NextRequest } from 'next/server';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const DAILY_CAP = 40;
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    typeof (body as Record<string, unknown>).attemptId !== 'string' ||
    !UUID.test((body as Record<string, unknown>).attemptId as string)
  ) {
    return Response.json({ error: 'Enter a valid attempt.' }, { status: 400 });
  }

  const user = await ensureUser(await identity(request));
  const attemptId = (body as { attemptId: string }).attemptId;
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
  const rubric = question?.kind === 'frq' ? question.rubric : undefined;
  if (!question || question.kind !== 'frq' || !rubric?.length) {
    return Response.json(
      { error: 'That answer was not found.' },
      { status: 404 },
    );
  }
  return withUserGradeLock(user.id, async () => {
    const existing = await getFrqGrade(user.id, attemptId, db);
    if (existing)
      return Response.json(
        { grade: existing, answerTruncated: answer.length > ANSWER_LIMIT },
        { status: 200 },
      );
    if (
      (await countFrqGradesSince(
        user.id,
        new Date(Date.now() - 24 * 60 * 60 * 1000),
        db,
      )) >= DAILY_CAP
    ) {
      return Response.json(
        {
          error:
            'You have reached today’s limit of 40 AI grades. Try again tomorrow.',
        },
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
      if (error instanceof GradingProviderUnsupportedError) {
        return Response.json(
          { error: 'AI grading runs on Gemini. The tutor is set to ChatGPT.' },
          { status: 503 },
        );
      }
      if (error instanceof GraderOutputError) {
        return Response.json(
          { error: 'The grader returned something unusable. Try again.' },
          { status: 502 },
        );
      }
      if (error instanceof GraderUnavailableError) {
        return Response.json(
          { error: 'The grader could not reach Gemini. Try again.' },
          { status: 502 },
        );
      }
      throw error;
    }
  });
}
