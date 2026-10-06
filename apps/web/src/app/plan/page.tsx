import Link from 'next/link';
import { getTopics, loadCourses } from '@ayc/content';
import { ensureUser, progressFor, queueCounts, startedTopicIds } from '@ayc/db';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { buildCourseSchedule, type PlanTopic } from '@/lib/plan';
import { courseTopicProgress } from '@/lib/progress';
import { selectFlashcardQueue } from '@/lib/flashcards';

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
  const [queue, startedByCourse] = await Promise.all([
    queueCounts(user.id, today),
    Promise.all(courses.map((course) => startedTopicIds(user.id, course.slug))),
  ]);
  if (queue.due > 0)
    items.push({
      date: todayStart,
      course: 'All courses',
      title: `Review ${queue.due} missed ${queue.due === 1 ? 'question' : 'questions'}`,
      detail: 'Questions ready now',
      href: '/review',
      kind: 'Review',
    });
  const courseItems = await Promise.all(
    courses.map(async (course, index) => {
      const topics = (
        await Promise.all(
          course.units.map((unit) => getTopics(course, unit.number)),
        )
      ).flat();
      const started = new Set(startedByCourse[index]);
      const cards = topics.flatMap((topic) =>
        (topic.flashcards ?? []).map((card) => ({
          ...card,
          topicId: topic.id,
        })),
      );
      const [progress, topicProgress] = await Promise.all([
        progressFor(
          user.id,
          course.slug,
          cards.map((card) => card.id),
        ),
        courseTopicProgress(course),
      ]);
      const cardQueue = selectFlashcardQueue(cards, progress, started, today);
      const masteryById = new Map(
        topicProgress.map((topic) => [topic.topicId, topic.mastery]),
      );
      const planTopics: PlanTopic[] = topics.map((topic) => {
        const unit = Number(topic.id.split('.')[0]);
        return {
          id: topic.id,
          title: topic.title,
          unit,
          unitTitle:
            course.units.find((item) => item.number === unit)?.title ?? '',
          mastered: (masteryById.get(topic.id) ?? 0) >= 1,
          started: started.has(topic.id),
          mastery: masteryById.get(topic.id) ?? 0,
        };
      });
      const scheduled = buildCourseSchedule(
        { slug: course.slug, title: course.title, examDate: course.exam.date },
        planTopics,
        today,
      );
      if (cardQueue.dueCount + cardQueue.newCount > 0)
        scheduled.push({
          date: new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate(),
          ),
          course: course.title,
          title: `Review ${cardQueue.newCount} new, ${cardQueue.dueCount} due flashcards`,
          detail: 'Study today’s new cards and scheduled reviews',
          href: `/c/${course.slug}/flashcards`,
          kind: 'Flashcards',
        });
      return scheduled;
    }),
  );
  items.push(...courseItems.flat());
  const visible = items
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
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li key={`${item.kind}/${item.course}/${item.title}/${index}`}>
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
                  {item.kind} · {humanDate(item.date)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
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
