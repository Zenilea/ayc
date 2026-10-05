import Link from 'next/link';
import { loadCourses } from '@ayc/content';
import { allCourseProgress, attemptsPerDay, ensureUser, localDayKey } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { DailyGoal } from '@/components/DailyGoal';
import { StreakCard } from '@/components/StreakCard';
import { identity } from '@/lib/auth';
import { summarizeStreak } from '@/lib/streak';

export const dynamic = 'force-dynamic';

export default async function MePage() {
  const [courses, user] = await Promise.all([loadCourses(), ensureUser(await identity())]);
  const progress = await allCourseProgress(user.id);

  const rows = courses.map((course) => {
    const counts = progress[course.slug] ?? { started: 0, mastered: 0 };
    return { course, ...counts };
  });
  const started = rows.reduce((sum, row) => sum + row.started, 0);
  const mastered = rows.reduce((sum, row) => sum + row.mastered, 0);
  const days = await attemptsPerDay(user.id);
  const summary = summarizeStreak(days, localDayKey(new Date()));
  const untouched = started === 0;

  return <div className="mx-auto max-w-3xl">
    <header className="mb-7">
      <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">Your learning space</p>
      <h1 className="font-display text-4xl font-extrabold">My learning</h1>
    </header>

    <section aria-label="Streak and daily goal" className="mb-8 grid gap-3 sm:grid-cols-2">
      <StreakCard summary={summary} hasHistory={days.length > 0} />
      <DailyGoal summary={summary} />
    </section>

    {untouched ? (
      <EmptyState title="Nothing started yet">Choose any course and answer a question in a topic. This page will keep track from there.</EmptyState>
    ) : (
      <>
        <section aria-labelledby="totals-heading" className="mb-8">
          <h2 id="totals-heading" className="sr-only">Your totals</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-panel border border-line bg-paper p-5">
              <p className="font-display text-3xl font-extrabold">{started}</p>
              <p className="mt-1 text-sm text-muted">topics started</p>
            </div>
            <div className="rounded-panel border border-line bg-paper p-5">
              <p className="font-display text-3xl font-extrabold">{mastered}</p>
              <p className="mt-1 text-sm text-muted">topics mastered</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="courses-heading">
          <h2 id="courses-heading" className="mb-3 font-display text-2xl font-extrabold">By course</h2>
          <ul className="space-y-3">
            {rows.filter((row) => row.started > 0).map((row) => (
              <li key={row.course.slug} className={`course-${row.course.slug} rounded-panel border border-line bg-paper p-5`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-extrabold">{row.course.title}</h3>
                  <p className="text-sm text-muted">{row.started} started · {row.mastered} mastered</p>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={row.mastered} aria-valuemin={0} aria-valuemax={row.started} aria-label={`${row.mastered} of ${row.started} started topics mastered in ${row.course.title}`}>
                  <div className="h-full rounded-full bg-ink" style={{ width: `${row.started === 0 ? 0 : (row.mastered / row.started) * 100}%` }} />
                </div>
                <Link href={`/c/${row.course.slug}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2 hover:text-ink">
                  Back to {row.course.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="untouched-heading" className="mt-10">
          <h2 id="untouched-heading" className="mb-3 font-display text-2xl font-extrabold">Not started</h2>
          <ul className="space-y-2">
            {rows.filter((row) => row.started === 0).map((row) => (
              <li key={row.course.slug}>
                <Link href={`/c/${row.course.slug}`} className="flex min-h-12 items-center justify-between gap-3 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink">
                  {row.course.title}
                  <span className="text-muted" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </>
    )}
  </div>;
}