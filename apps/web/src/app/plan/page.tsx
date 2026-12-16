import Link from 'next/link';
import { loadCourses } from '@ayc/content';
import { ensureUser, queueCounts } from '@ayc/db';
import { loadReviewBank } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import {
  buildStudySchedule,
  groupPlanItemsByDate,
  planItemTitle,
} from '@/lib/plan';
import { loadStudyState } from '@/lib/study-state';

export const dynamic = 'force-dynamic';

type PlanItem = import('@/lib/plan').ScheduledPlanItem;

export default async function PlanPage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const { questionIds } = await loadReviewBank(courses);
  const today = new Date();
  const week = new Date(today);
  week.setDate(today.getDate() + 7);
  const [queue, courseSchedules] = await Promise.all([
    queueCounts(user.id, questionIds, today),
    Promise.all(
      courses.map(async (course) => {
        const study = await loadStudyState(user, course, today);
        return {
          course,
          topics: study.topics,
          flashcards: {
            newCount: study.flashcardQueue.newCount,
            dueCount: study.flashcardQueue.dueCount,
          },
        };
      }),
    ),
  ]);
  const visible = buildStudySchedule(courseSchedules, queue.due, today).filter(
    (item) => item.date <= week,
  );
  const todayItems = visible.filter((item) => sameDay(item.date, today));
  const weekItems = visible.filter((item) => !sameDay(item.date, today));
  return (
    <div className="mx-auto max-w-4xl">
      <Breadcrumbs items={[{ label: 'Today', href: '/' }, { label: 'Plan' }]} />
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Study plan</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          New topics are paced to each exam date. Unfinished topics with low
          mastery return for another look.
        </p>
      </header>
      <PlanSection
        title="Today"
        items={todayItems}
        empty="Nothing is due today. Pick a new topic or rest."
      />
      <PlanSection
        title="This week"
        items={weekItems}
        empty="No other study items are scheduled this week."
      />
    </div>
  );
}

function PlanSection({
  title,
  items,
  empty,
}: {
  title: string;
  items: PlanItem[];
  empty: string;
}) {
  return (
    <section className="mb-8" aria-label={title}>
      <h2 className="mb-4 font-display text-2xl font-extrabold">{title}</h2>
      {items.length ? (
        <div className="space-y-6">
          {groupPlanItemsByDate(items).map((day) => (
            <section
              key={day.date.toISOString()}
              aria-label={humanDate(day.date)}
            >
              {title !== 'Today' && (
                <h3 className="mb-2 font-semibold">
                  {humanDate(day.date)} · {day.estimatedMinutes} min
                </h3>
              )}
              {title === 'Today' && (
                <p className="mb-2 text-sm text-muted">
                  Estimated study time: {day.estimatedMinutes} min
                </p>
              )}
              <ul className="space-y-2">
                {day.items.map((item, index) => (
                  <li
                    key={`${item.kind}/${item.course}/${item.title}/${index}`}
                  >
                    <Link
                      href={item.href}
                      className={[
                        'flex min-h-14 flex-wrap items-center justify-between gap-2',
                        'rounded-panel border border-line bg-paper px-4 py-3',
                        'hover:border-ink',
                      ].join(' ')}
                    >
                      <span>
                        <span className="font-semibold">
                          {planItemTitle(item)}
                        </span>
                        <span className="mt-1 block text-sm text-muted">
                          {item.course} · {item.detail}
                        </span>
                        {item.kind === 'Unscheduled' && (
                          <span className="mt-1 block max-w-2xl text-sm text-muted">
                            {item.title.startsWith('Some study work')
                              ? 'This work was left off because the schedule has no open study time.'
                              : 'These topics were left off because there are not enough study days before the exam.'}
                          </span>
                        )}
                      </span>
                      <span className="text-sm font-semibold text-muted">
                        {item.kind === 'Unscheduled'
                          ? 'Needs a closer look'
                          : `${item.kind} · ${item.estimatedMinutes} min`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <p className="rounded-panel border border-line bg-paper p-4 text-muted">
          {empty}
        </p>
      )}
    </section>
  );
}

function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

function humanDate(date: Date) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
