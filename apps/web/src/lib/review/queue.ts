import { getQuestionBank, type Course } from '@ayc/content';
import {
  dueReviewCards,
  ensureCard,
  findCard,
  nextDueAt,
  queueCounts,
  saveSchedule,
  type AycDb,
} from '@ayc/db';
import { usableQuestions } from '../practice-questions';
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

export async function loadReviewBank(courses: Course[]) {
  const banks = new Map(
    await Promise.all(
      courses.map(
        async (course) => [course.slug, await getQuestionBank(course)] as const,
      ),
    ),
  );
  const questionIds = Array.from(banks.values()).flatMap(
    (bank) => bank?.all.filter((q) => q.kind === 'mcq').map((q) => q.id) ?? [],
  );
  return { banks, questionIds };
}

export async function loadReviewQueue(
  userId: string,
  courses: Course[],
  now = new Date(),
) {
  const { banks, questionIds } = await loadReviewBank(courses);
  const [cards, counts, next] = await Promise.all([
    dueReviewCards(userId, questionIds, now, 5),
    queueCounts(userId, questionIds, now),
    nextDueAt(userId, questionIds, now),
  ]);
  const questions = cards.flatMap((card) => {
    const bank = banks.get(card.course);
    const question = bank?.byId.get(card.questionId);
    if (!question || question.topicId !== card.topicId) return [];
    const [view] = usableQuestions([question], bank?.stimuli);
    return view?.kind === 'mcq' ? [{ card, view }] : [];
  });
  return { questions, counts, next };
}
