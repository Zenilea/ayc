'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useHydrated } from '@/lib/use-hydrated';
import { McqItem } from './McqItem';
import { shuffleOptions, type McqItemData } from '@/lib/practice-types';
import { Button } from './ui/button';

export type ReviewCardData = {
  id: string;
  course: string;
  topicId: string;
  unitNumber: number;
  state: string;
  reps: number;
  lapses: number;
};

export type ReviewQuestion = { kind: 'mcq'; item: McqItemData } | null;

/** Moves to the next card. The server owns the queue, so a refresh is the source of truth. */
function NextButton() {
  const router = useRouter();
  return (
    <Button
      type="button"
      onClick={() => router.refresh()}
      className="text-sm font-semibold"
    >
      Next question
    </Button>
  );
}

export function ReviewCard({
  card,
  index,
  question,
}: {
  card: ReviewCardData;
  index: number;
  question: ReviewQuestion;
}) {
  const [answered, setAnswered] = useState<boolean | null>(null);
  const hydrated = useHydrated();
  const topicHref = `/c/${card.course}/u/${card.unitNumber}/t/${card.topicId}/practice`;

  return (
    <li
      className="rounded-panel border border-line bg-paper p-5"
      data-review-hydrated={hydrated ? 'true' : 'false'}
    >
      <p className="text-xs font-bold text-muted">
        {index + 1}. {card.course} · {card.topicId} ·{' '}
        {card.state === 'relearning'
          ? 'back for another go'
          : 'new to the queue'}
      </p>
      {question === null && (
        <p className="mt-2 text-sm text-muted">
          This question is no longer in the bank. It will be cleaned up at the
          next fix.
        </p>
      )}
      {question?.kind === 'mcq' && (
        <div className="mt-3">
          <McqItem
            question={{
              ...question.item,
              options: shuffleOptions(question.item.options, card.id),
              course: card.course,
              topicId: card.topicId,
              unitNumber: card.unitNumber,
            }}
            onAnswered={(_id, outcome) => setAnswered(outcome.correct)}
            onReported={() => undefined}
          />
          {answered !== null && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm font-semibold">
                {answered
                  ? 'It will come back later, further out.'
                  : 'It will come back tomorrow.'}
              </p>
              <NextButton />
            </div>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Link
          href={topicHref}
          className={[
            'inline-flex min-h-11 items-center rounded-control border border-line',
            'px-4 text-sm font-semibold hover:border-ink',
          ].join(' ')}
        >
          Open the topic
        </Link>
        <p className="text-xs text-muted">
          {card.reps > 0
            ? `Reviewed ${card.reps} time${card.reps === 1 ? '' : 's'}`
            : 'First time seeing this'}
          {card.lapses > 0 ? ` · forgotten ${card.lapses}×` : ''}
        </p>
      </div>
    </li>
  );
}
