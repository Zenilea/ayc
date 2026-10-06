import Link from 'next/link';
import { loadCourses } from '@ayc/content';
import { ensureUser, queueCounts } from '@ayc/db';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import {
  buildCourseSchedule,
  fitPlanItemsToDailyBudget,
  FLASHCARDS_PER_ESTIMATE,
  groupPlanItemsByDate,
  MINUTES_PER_REVIEW_QUESTION,
  MINUTES_PER_TEN_FLASHCARDS,
} from '@/lib/plan';
import { loadStudyState } from '@/lib/study-state';
import { pluralize } from '@/lib/plural';

export const dynamic = 'force-dynamic';

type PlanItem = import('@/lib/plan').ScheduledPlanItem;

export default async function PlanPage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const week = new Date(today);
  week.setDate(today.getDate() + 7);
  const items: PlanItem[] = [];
  const [queue, courseItems] = await Promise.all([
    queueCounts(user.id, today),
    Promise.all(
      courses.map(async (course) => {
        const study = await loadStudyState(user, course, today);
        const scheduled = buildCourseSchedule(course, study.topics, today);
        const cardQueue = study.flashcardQueue;
        if (cardQueue.dueCount + cardQueue.newCount > 0)
          scheduled.push({
            date: new Date(
              today.getFullYear(),
              today.getMonth(),
              today.getDate(),
            ),
            course: course.title,
            title: `Review ${pluralize(cardQueue.newCount, 'new card')}, ${pluralize(cardQueue.dueCount, 'due card')}`,
            detail: 'Study today’s new cards and scheduled reviews',
            href: `/c/${course.slug}/flashcards`,
            kind: 'Flashcards',
            estimatedMinutes: Math.ceil(
              ((cardQueue.dueCount + cardQueue.newCount) /
                FLASHCARDS_PER_ESTIMATE) *
                MINUTES_PER_TEN_FLASHCARDS,
            ),
            flashcardCounts: {
              new: cardQueue.newCount,
              due: cardQueue.dueCount,
            },
          });
        return scheduled;
      }),
    ),
  ]);
  if (queue.due > 0)
    items.push({
      date: todayStart,
      course: 'All courses',
      title: `Review ${pluralize(queue.due, 'missed question')}`,
      detail: 'Questions ready now',
      href: '/review',
      kind: 'Review',
      estimatedMinutes: queue.due * MINUTES_PER_REVIEW_QUESTION,
      reviewQuestionCount: queue.due,
    });
  items.push(...courseItems.flat());
  const visible = fitPlanItemsToDailyBudget(items)
    .filter((item) => item.date <= week)
    .sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        a.course.localeCompare(b.course) ||
        itemOrder(a.kind) - itemOrder(b.kind),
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
                      className="flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-panel border border-line bg-paper px-4 py-3 hover:border-ink"
                    >
                      <span>
                        <span className="font-semibold">{item.title}</span>
                        <span className="mt-1 block text-sm text-muted">
                          {item.course} · {item.detail}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-muted">
                        {item.kind} · {item.estimatedMinutes} min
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

function itemOrder(kind: PlanItem['kind']) {
  return { Review: 0, Flashcards: 1, Learn: 2, 'Mock exam': 3 }[kind];
}

function humanDate(date: Date) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
