import Link from 'next/link';
import { dueCards, ensureUser, nextDueAt, queueCounts } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { cardQuestion } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import { whenLabel } from '@/lib/when';

export const dynamic = 'force-dynamic';

/**
 * The review queue. It holds only questions that need another look: ones answered
 * wrong, or rated as forgotten when reviewed. A question answered right first time
 * never appears here.
 */
export default async function ReviewPage() {
  const user = await ensureUser(await identity());
  const [cards, counts, next] = await Promise.all([dueCards(user.id), queueCounts(user.id), nextDueAt(user.id)]);
  const questions = await Promise.all(cards.slice(0, 5).map(async (card) => ({
    card,
    question: await cardQuestion(card),
  })));

  return <div className="mx-auto max-w-3xl">
    <header className="mb-7">
      <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">Spaced repetition</p>
      <h1 className="font-display text-4xl font-extrabold">Review queue</h1>
      <p className="mt-3 leading-7 text-muted">
        Questions you got wrong, brought back at the moment you are about to forget them.
      </p>
    </header>

    <section aria-label="Queue summary" className="mb-8 grid gap-3 sm:grid-cols-3">
      <div className="rounded-panel border border-line bg-paper p-4">
        <p className="font-display text-2xl font-extrabold">{counts.due}</p>
        <p className="mt-1 text-sm text-muted">ready now</p>
      </div>
      <div className="rounded-panel border border-line bg-paper p-4">
        <p className="font-display text-2xl font-extrabold">{counts.upcoming}</p>
        <p className="mt-1 text-sm text-muted">scheduled</p>
      </div>
      <div className="rounded-panel border border-line bg-paper p-4">
        <p className="font-display text-2xl font-extrabold">{counts.total}</p>
        <p className="mt-1 text-sm text-muted">in the queue</p>
      </div>
    </section>

    {counts.due === 0 ? (
      <EmptyState title={counts.total > 0 ? 'Nothing is due right now' : 'Your queue is empty'}>
        {counts.total > 0
          ? `The next question is due ${whenLabel(next)}. Nothing to do right now is a good sign.`
          : 'Answer a practice question and anything you get wrong will turn up here to be looked at again.'}
      </EmptyState>
    ) : (
      <>
        <section aria-labelledby="now-heading">
          <h2 id="now-heading" className="mb-3 font-display text-2xl font-extrabold">Ready now ({counts.due})</h2>
          <ol className="space-y-3">
            {questions.map(({ card, question }, index) => (
              <li key={card.id} className="rounded-panel border border-line bg-paper p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  {index + 1}. {card.course} · {card.topicId} · {card.state === 'relearning' ? 'back for another go' : 'new to the queue'}
                </p>
                {question ? (
                  <>
                    <p className="mt-2 leading-7">{question.stem}</p>
                    {question.kind === 'mcq' && question.options && (
                      <ul className="mt-2 space-y-1">
                        {question.options.map((option) => (
                          <li key={option.key} className="flex gap-2 text-sm leading-6">
                            <span className="shrink-0 font-bold">{option.key}</span>
                            <span>{option.text}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-sm text-muted">This question is no longer in the bank. It will be cleaned up at the next fix.</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Link href={`/c/${card.course}/u/${card.topicId.split('.')[0]}/t/${card.topicId}/practice`} className="inline-flex min-h-11 items-center rounded-control border border-line px-4 text-sm font-semibold hover:border-ink">
                    Answer in the topic
                  </Link>
                  <p className="text-xs text-muted">
                    {card.reps > 0 ? `Reviewed ${card.reps} time${card.reps === 1 ? '' : 's'}` : 'First time seeing this'}
                    {card.lapses > 0 ? ` · forgotten ${card.lapses}×` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted">
            When you answer these in the topic, anything you get wrong comes straight back here.
          </p>
        </section>
      </>
    )}

    <section aria-labelledby="upcoming-heading" className="mt-10">
      <h2 id="upcoming-heading" className="mb-3 font-display text-2xl font-extrabold">Coming up</h2>
      {next ? (
        <p className="leading-7 text-muted">The next question is due {whenLabel(next)}.</p>
      ) : (
        <p className="leading-7 text-muted">Nothing scheduled yet.</p>
      )}
    </section>
  </div>;
}