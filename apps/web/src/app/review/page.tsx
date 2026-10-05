import { dueReviewCards, ensureUser, nextDueAt, queueCounts } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { ReviewCard, type ReviewQuestion } from '@/components/ReviewCard';
import { cardQuestion } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import { whenLabel } from '@/lib/when';

export const dynamic = 'force-dynamic';

/**
 * The review queue. It holds only questions that need another look: ones answered
 * wrong, in practice or here. Due cards are answered inline, through the same
 * /api/attempts path as practice. A question answered right first time never appears.
 */
export default async function ReviewPage() {
  const user = await ensureUser(await identity());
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

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-7">
        <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">
          Spaced repetition
        </p>
        <h1 className="font-display text-4xl font-extrabold">Review queue</h1>
        <p className="mt-3 leading-7 text-muted">
          Questions you got wrong, brought back at the moment you are about to
          forget them.
        </p>
      </header>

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
              ? 'Nothing is due right now'
              : 'Your queue is empty'
          }
        >
          {counts.total > 0
            ? `The next question is due ${whenLabel(next)}. Nothing to do right now is a good sign.`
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

      <section aria-labelledby="upcoming-heading" className="mt-10">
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
