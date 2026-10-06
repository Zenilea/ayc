import Link from 'next/link';
import { EmptyState } from './EmptyState';
import { masteryExplanation } from '@/lib/progress';

type CourseSummary = {
  course: { slug: string; title: string };
  started: number;
  mastery: number;
};

export function LearningProgress({
  rows,
  started,
  overallMastery,
}: {
  rows: CourseSummary[];
  started: number;
  overallMastery: number;
}) {
  if (started === 0)
    return (
      <EmptyState title="Nothing started yet">
        Choose any course and answer a question in a topic. This page will keep
        track from there.
      </EmptyState>
    );

  return (
    <>
      <section aria-labelledby="totals-heading" className="mb-8">
        <h2 id="totals-heading" className="sr-only">
          Your totals
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-panel border border-line bg-paper p-5">
            <p className="font-display text-3xl font-extrabold">{started}</p>
            <p className="mt-1 text-sm text-muted">topics started</p>
          </div>
          <div className="rounded-panel border border-line bg-paper p-5">
            <p className="font-display text-3xl font-extrabold">
              {overallMastery}%
            </p>
            <p className="mt-1 text-sm text-muted">
              mastery across started courses
            </p>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">{masteryExplanation}</p>
      </section>
      <section aria-labelledby="courses-heading" className="mb-8">
        <h2
          id="courses-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          By course
        </h2>
        <ul className="space-y-3">
          {rows
            .filter((row) => row.started > 0)
            .map((row) => (
              <li
                key={row.course.slug}
                className={`course-${row.course.slug} rounded-panel border border-line bg-paper p-5`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-extrabold">
                    {row.course.title}
                  </h3>
                  <p className="text-sm text-muted">
                    {row.started} topics started · {row.mastery}% mastery
                  </p>
                </div>
                <div
                  className="mt-3 h-2 w-full overflow-hidden rounded-full bg-soft"
                  role="progressbar"
                  aria-valuenow={row.mastery}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${row.mastery}% mastery in ${row.course.title}`}
                >
                  <div
                    className="h-full rounded-full bg-success"
                    style={{ width: `${row.mastery}%` }}
                  />
                </div>
                <Link
                  href={`/c/${row.course.slug}`}
                  className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2 hover:text-ink"
                >
                  Open {row.course.title}
                </Link>
              </li>
            ))}
        </ul>
      </section>
      <section aria-labelledby="untouched-heading" className="mb-8">
        <h2
          id="untouched-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Not started
        </h2>
        <ul className="space-y-2">
          {rows
            .filter((row) => row.started === 0)
            .map((row) => (
              <li key={row.course.slug}>
                <Link
                  href={`/c/${row.course.slug}`}
                  className="flex min-h-12 items-center justify-between gap-3 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
                >
                  {row.course.title}
                  <span className="text-muted" aria-hidden="true">
                    →
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}
