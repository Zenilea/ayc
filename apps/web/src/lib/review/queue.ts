import { getQuestions, getStimuli, type Question } from '@ayc/content';
import { ensureCard, findCard, saveSchedule, type AycDb } from '@ayc/db';
import { schedule, type Card, type Rating } from './scheduler';

/** The database row and the scheduler's in-memory shape are the same fields. */
function toCard(row: {
  state: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReviewedAt: Date | null;
}): Card {
  return {
    state: row.state as Card['state'],
    stability: row.stability,
    difficulty: row.difficulty,
    reps: row.reps,
    lapses: row.lapses,
    lastReviewedAt: row.lastReviewedAt,
  };
}

/**
 * Record how a question went, and schedule it for review when it needs another look.
 *
 * A right answer on a card that already exists still pushes the card out; a right
 * answer on a question with no card creates none, because a question answered
 * correctly on the first attempt does not need a queue slot.
 */
export async function reviewAnAttempt(input: {
  userId: string;
  course: string;
  topicId: string;
  questionId: string;
  correct: boolean;
  db?: AycDb;
  now?: Date;
}): Promise<'created' | 'scheduled' | 'ignored'> {
  const now = input.now ?? new Date();
  // Look before writing. Creating a card and then deciding it is not needed would leave
  // a permanently unreviewable row in the queue for every question answered correctly.
  const existing = await findCard(input.userId, input.questionId, input.db);
  if (!existing && input.correct) return 'ignored';

  const row = existing ?? (await ensureCard(input, input.db));
  const wasAbsent = row.reps === 0 && row.lastReviewedAt === null;

  // Correct is treated as "good": remembered. There is no UI yet for choosing among
  // hard/good/easy, and defaulting to the middle is the safe reading.
  const rating: Rating = input.correct ? 'good' : 'again';
  const next = schedule(toCard(row), rating, now);
  await saveSchedule(
    {
      id: row.id,
      state: next.card.state,
      stability: next.card.stability,
      difficulty: next.card.difficulty,
      reps: next.card.reps,
      lapses: next.card.lapses,
      dueAt: next.dueAt,
      reviewedAt: now,
    },
    input.db,
  );

  return wasAbsent ? 'created' : 'scheduled';
}

/**
 * The question text for a queue card. A card can outlive its question if the bank is
 * edited, so callers must handle a null here rather than assume it exists.
 */
export async function cardQuestion(card: {
  course: string;
  topicId: string;
  questionId: string;
}): Promise<
  | (Question & { stimulus?: { title: string; body: string; note?: string } })
  | null
> {
  const questions = await getQuestions(card.course, card.topicId);
  const question = questions.find((item) => item.id === card.questionId);
  if (!question) return null;
  const stimulus = (await getStimuli(card.course)).find(
    (item) => item.id === question.stimulusId,
  );
  return stimulus
    ? {
        ...question,
        stimulus: {
          title: stimulus.title,
          body: stimulus.body,
          ...(stimulus.note ? { note: stimulus.note } : {}),
        },
      }
    : question;
}
