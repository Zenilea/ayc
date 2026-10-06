import {
  dueReviewCards,
  ensureUser,
  latestWrongAttempts,
  nextDueAt,
  progressFor,
  queueCounts,
  startedTopicIds,
} from '@ayc/db';
import Link from 'next/link';
import { loadCourses, getTopics } from '@ayc/content';
import { EmptyState } from '@/components/EmptyState';
import { ReviewCard, type ReviewQuestion } from '@/components/ReviewCard';
import { cardQuestion } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import { whenLabel } from '@/lib/when';
import { selectFlashcardQueue } from '@/lib/flashcards';

export const dynamic = 'force-dynamic';

/**
 * The review queue. It holds only questions that need another look: ones answered
 * wrong, in practice or here. Due cards are answered inline, through the same
 * /api/attempts path as practice. A question answered right first time never appears.
 */
export default async function ReviewPage() {
  const [user, courses] = await Promise.all([
    ensureUser(await identity()),
    loadCourses(),
  ]);
  const [cards, counts, next] = await Promise.all([
    dueReviewCards(user.id),
    queueCounts(user.id),
    nextDueAt(user.id),
  ]);
  const questions = await Promise.all(
    cards.slice(0, 5).map(async (card) => {
      const question = await cardQuestion(card);
      let view: ReviewQuestion = null;
      if (
        question?.kind === 'mcq' &&
        question.options?.length &&
        question.answer
      ) {
        view = {
          kind: 'mcq',
          item: {
            id: question.id,
            stem: question.stem,
            difficulty: question.difficulty,
            kind: 'mcq',
            options: question.options.map(({ key, text }) => ({ key, text })),
          },
        };
      }
      return { card, view };
    }),
  );
  const flashcardCounts = await Promise.all(
    courses.map(async (course) => {
      const topics = (
        await Promise.all(
          course.units.map((unit) => getTopics(course, unit.number)),
        )
      ).flat();
      const allCards = topics.flatMap((topic) =>
        (topic.flashcards ?? []).map((card) => ({
          ...card,
          topicId: topic.id,
        })),
      );
      const [progress, started] = await Promise.all([
        progressFor(
          user.id,
          course.slug,
          allCards.map((card) => card.id),
        ),
        startedTopicIds(user.id, course.slug),
      ]);
      return {
        course,
        ...selectFlashcardQueue(
          allCards,
          progress,
          new Set(started),
          new Date(),
        ),
      };
    }),
  );
  const mistakes = await latestWrongAttempts(user.id);
  const newFlashcards = flashcardCounts.reduce(
    (total, item) => total + item.newCount,
    0,
  );

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Review</h1>
        <p className="mt-3 leading-7 text-muted">
          Questions you got wrong, brought back at the moment you are about to
          forget them.
        </p>
      </header>

      <section
        aria-label="Review options"
        className="mb-8 grid gap-3 sm:grid-cols-2"
      >
        <Link
          href="/review"
          className="rounded-panel border border-line bg-paper p-4 hover:border-ink"
        >
          <p className="font-display text-2xl font-extrabold">{counts.due}</p>
          <p className="font-semibold">Missed questions ready</p>
          <p className="mt-1 text-sm text-muted">
            {counts.total} questions in your queue
          </p>
        </Link>
        <Link
          href="/me/mistakes"
          className="rounded-panel border border-line bg-paper p-4 hover:border-ink"
        >
          <p className="font-display text-2xl font-extrabold">
            {mistakes.length}
          </p>
          <p className="font-semibold">Mistake notebook</p>
          <p className="mt-1 text-sm text-muted">
            Browse missed questions by course and topic
          </p>
        </Link>
        {flashcardCounts.map(({ course, dueCount, newCount }) => (
          <Link
            key={course.slug}
            href={`/c/${course.slug}/flashcards`}
            className="rounded-panel border border-line bg-paper p-4 hover:border-ink"
          >
            <p className="font-display text-2xl font-extrabold">
              {newCount} new, {dueCount} due
            </p>
            <p className="font-semibold">{course.title} flashcards</p>
            <p className="mt-1 text-sm text-muted">
              Open this course’s flashcard deck
            </p>
          </Link>
        ))}
      </section>

      <section
        aria-label="Queue summary"
        className="mb-8 grid gap-3 sm:grid-cols-3"
      >
        <div className="rounded-panel border border-line bg-paper p-4">
          <p className="font-display text-2xl font-extrabold">{counts.due}</p>
          <p className="mt-1 text-sm text-muted">ready now</p>
        </div>
        <div className="rounded-panel border border-line bg-paper p-4">
          <p className="font-display text-2xl font-extrabold">
            {counts.upcoming}
          </p>
          <p className="mt-1 text-sm text-muted">scheduled</p>
        </div>
        <div className="rounded-panel border border-line bg-paper p-4">
          <p className="font-display text-2xl font-extrabold">{counts.total}</p>
          <p className="mt-1 text-sm text-muted">in the queue</p>
        </div>
      </section>

      {counts.due === 0 ? (
        <EmptyState
          title={
            counts.total > 0
              ? 'No missed questions are due yet'
              : newFlashcards > 0
                ? 'New flashcards are ready'
                : 'Your queue is empty'
          }
        >
          {counts.total > 0
            ? `The next missed question is due ${whenLabel(next)}. You can study any new cards shown above while you wait.`
            : newFlashcards > 0
              ? `You have ${newFlashcards} new flashcards ready across your courses. Open a deck above to study them.`
              : 'Answer a practice question and anything you get wrong will turn up here to be looked at again.'}
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="now-heading">
            <h2
              id="now-heading"
              className="mb-3 font-display text-2xl font-extrabold"
            >
              Ready now ({counts.due})
            </h2>
            <ol className="space-y-3">
              {questions.map(({ card, view }, index) => (
                <ReviewCard
                  key={card.id}
                  index={index}
                  question={view}
                  card={{
                    id: card.id,
                    course: card.course,
                    topicId: card.topicId,
                    state: card.state,
                    reps: card.reps,
                    lapses: card.lapses,
                  }}
                />
              ))}
            </ol>
            {counts.due > questions.length && (
              <p className="mt-4 text-sm text-muted">
                Showing the first {questions.length}. The rest follow as you
                finish these.
              </p>
            )}
          </section>
        </>
      )}

      <section aria-labelledby="upcoming-heading" className="mt-8">
        <h2
          id="upcoming-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Coming up
        </h2>
        {next ? (
          <p className="leading-7 text-muted">
            The next question is due {whenLabel(next)}.
          </p>
        ) : (
          <p className="leading-7 text-muted">Nothing scheduled yet.</p>
        )}
      </section>
    </div>
  );
}
