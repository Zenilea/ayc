import { getCourse, getQuestions, getTopic } from '@ayc/content';
import { getDb, recordAttempt, touchTopicProgress, type AycDb } from '@ayc/db';
import { reviewAnAttempt } from '@/lib/review/queue';
import { revealFor } from '@/lib/practice-questions';

export class AnswerRecordError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 413,
  ) {
    super(message);
  }
}

/** Validate and record an answer using the same content and progress rules everywhere. */
export async function recordAnswer(input: {
  userId: string;
  course: string;
  topicId: string;
  questionId: string;
  answer: string;
  source?: 'practice' | 'tutor';
  db?: AycDb;
}) {
  if (
    !/^[a-z0-9-]+$/.test(input.course) ||
    !/^\d+\.\d+$/.test(input.topicId) ||
    !/^[a-z0-9-]+-\d+\.\d+-q\d+$/.test(input.questionId) ||
    !input.questionId.startsWith(`${input.course}-${input.topicId}-q`) ||
    typeof input.answer !== 'string'
  ) {
    throw new AnswerRecordError('Invalid attempt', 400);
  }
  if (input.answer.length > 20_000)
    throw new AnswerRecordError('Answer too long', 413);

  const course = await getCourse(input.course);
  if (!course) throw new AnswerRecordError('Unknown course', 404);
  const topic = await getTopic(course, input.topicId);
  if (!topic) throw new AnswerRecordError('Unknown topic', 404);
  const question = (await getQuestions(course, topic.id)).find(
    (item) => item.id === input.questionId,
  );
  if (!question) throw new AnswerRecordError('Unknown question', 404);

  let correct: boolean | null = null;
  if (question.kind === 'mcq') {
    if (!question.options?.some((option) => option.key === input.answer)) {
      throw new AnswerRecordError('Answer must be one of the option keys', 400);
    }
    correct = input.answer === question.answer;
  }

  const db = input.db ?? (await getDb());
  const attempt = await recordAttempt(
    {
      userId: input.userId,
      course: input.course,
      topicId: input.topicId,
      questionId: input.questionId,
      answer: input.answer,
      correct,
      source: input.source,
    },
    db,
  );
  const progress =
    input.source === 'tutor'
      ? null
      : await touchTopicProgress(input.userId, input.course, input.topicId, db);

  // Reviews are secondary to the saved attempt and must never make recording fail.
  let review: 'created' | 'scheduled' | 'ignored' = 'ignored';
  if (correct !== null && input.source !== 'tutor') {
    try {
      review = await db.transaction((savepoint) =>
        reviewAnAttempt({
          userId: input.userId,
          course: input.course,
          topicId: input.topicId,
          questionId: input.questionId,
          correct,
          db: savepoint,
        }),
      );
    } catch (error) {
      // Preserve the saved attempt while leaving a trace of the failed review write.
      console.warn(
        `Review scheduling failed for ${input.questionId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      review = 'ignored';
    }
  }
  return {
    attempt,
    progress,
    review,
    question,
    correct,
    reveal: revealFor(question, correct),
  };
}
