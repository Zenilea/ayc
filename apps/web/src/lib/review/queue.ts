import { getQuestions } from '@ayc/content';
import { ensureCard, findCard, latestAttempts, saveSchedule, type AycDb } from '@ayc/db';
import { newCard, schedule, type Card, type Rating } from './scheduler';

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

  const row = existing ?? await ensureCard(input, input.db);
  const wasAbsent = row.reps === 0 && row.lastReviewedAt === null;

  // Correct is treated as "good": remembered. There is no UI yet for choosing among
  // hard/good/easy, and defaulting to the middle is the safe reading.
  const rating: Rating = input.correct ? 'good' : 'again';
  const next = schedule(toCard(row), rating, now);
  await saveSchedule({
    id: row.id,
    state: next.card.state,
    stability: next.card.stability,
    difficulty: next.card.difficulty,
    reps: next.card.reps,
    lapses: next.card.lapses,
    dueAt: next.dueAt,
    reviewedAt: now,
  }, input.db);

  return wasAbsent ? 'created' : 'scheduled';
}

/** Apply a student's own rating to a card they chose to review. */
export async function rateCard(input: {
  id: string;
  row: Parameters<typeof toCard>[0];
  rating: Rating;
  db?: AycDb;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const next = schedule(toCard(input.row), input.rating, now);
  return await saveSchedule({
    id: input.id,
    state: next.card.state,
    stability: next.card.stability,
    difficulty: next.card.difficulty,
    reps: next.card.reps,
    lapses: next.card.lapses,
    dueAt: next.dueAt,
    reviewedAt: now,
  }, input.db);
}

/**
 * The question text for a queue card. A card can outlive its question if the bank is
 * edited, so callers must handle a null here rather than assume it exists.
 */
export async function cardQuestion(card: { course: string; topicId: string; questionId: string }) {
  const questions = await getQuestions(card.course, card.topicId);
  return questions.find((question) => question.id === card.questionId) ?? null;
}

/** Convenience for the queue page: what is waiting, and what is the next question. */
export async function queueHead(userId: string, course: string, db?: AycDb) {
  const { dueCards } = await import('@ayc/db');
  const due = await dueCards(userId, new Date(), 1, db);
  const card = due[0];
  if (!card) return { card: null, question: null, answered: [] };
  return {
    card,
    question: await cardQuestion(card),
    answered: await latestAttempts(userId, course, card.topicId, db),
  };
}

export { newCard };