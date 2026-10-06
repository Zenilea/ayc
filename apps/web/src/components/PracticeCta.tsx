import type { TopicSummary } from '@ayc/db';
import Link from 'next/link';
import { Button } from './ui/button';

/**
 * The call to action at the foot of a topic page. Once a student has answered
 * anything it stops being a pitch and becomes a status, because "3 of 8
 * answered, 2 right" is more useful to someone returning to a topic than
 * "practice makes new ideas feel familiar" is.
 *
 * `gradable` is deliberately reported separately from `answered`: free-response
 * attempts have no correctness value, so folding them into a percentage would
 * claim a score nobody assigned.
 */
export function PracticeCta({
  course,
  unit,
  topicId,
  total,
  summary,
  flashcardHref,
  flashcardCount,
}: {
  course: string;
  unit: number;
  topicId: string;
  total: number;
  summary?: TopicSummary;
  flashcardHref?: string;
  flashcardCount?: number;
}) {
  const answered = summary?.answered ?? 0;
  const correct = summary?.correct ?? 0;
  const started = answered > 0;
  const allDone = total > 0 && answered >= total;

  const title = !started
    ? 'Ready to try a few?'
    : allDone
      ? 'You have answered all of them'
      : `${answered} of ${total} answered`;
  const detail = !started
    ? 'Practice makes new ideas feel familiar.'
    : allDone
      ? correct > 0
        ? `You got ${correct} of ${answered} right. Come back any time to try again.`
        : 'Your answers are saved. Come back any time to try again.'
      : correct > 0
        ? `${correct} right so far. The rest are still waiting.`
        : 'Your answers are saved. The rest are still waiting.';

  const percentage = total === 0 ? 0 : Math.round((answered / total) * 100);

  return (
    <div className="flex flex-col gap-4 rounded-card bg-[var(--course-tint)] p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-display text-xl font-extrabold">{title}</p>
        <p className="mt-1 text-sm text-muted">{detail}</p>
        {started && (
          <div
            className="mt-3 h-2 w-48 max-w-full overflow-hidden rounded-full bg-paper"
            role="progressbar"
            aria-valuenow={answered}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-label={`${answered} of ${total} questions answered`}
          >
            <div
              className="h-full rounded-full bg-ink"
              style={{ width: `${percentage}%` }}
            />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          href={`/c/${course}/u/${unit}/t/${topicId}/practice`}
          className="min-h-12 shrink-0"
        >
          {started ? 'Keep practising' : 'Practice this topic'}
          <span className="ml-2" aria-hidden="true">
            →
          </span>
        </Button>
        {flashcardHref && (flashcardCount ?? 0) > 0 && (
          <Link
            href={flashcardHref}
            className="inline-flex min-h-11 items-center rounded-control border border-line bg-paper px-4 text-sm font-semibold underline underline-offset-2"
          >
            Flashcards ({flashcardCount})
          </Link>
        )}
      </div>
    </div>
  );
}
