import Link from 'next/link';
import { getTopics, loadCourses } from '@ayc/content';
import { ensureUser, progressFor, queueCounts, startedTopicIds } from '@ayc/db';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

type PlanItem = {
  date: Date;
  course: string;
  title: string;
  detail: string;
  href: string;
  kind: string;
};

export default async function PlanPage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const today = new Date();
  const week = new Date(today);
  week.setDate(today.getDate() + 7);
  const items: PlanItem[] = [];
  const [queue, startedByCourse] = await Promise.all([
    queueCounts(user.id, today),
    Promise.all(courses.map((course) => startedTopicIds(user.id, course.slug))),
  ]);
  if (queue.due > 0)
    items.push({
      date: today,
      course: 'All courses',
      title: `Review ${queue.due} missed ${queue.due === 1 ? 'question' : 'questions'}`,
      detail: 'Questions ready now',
      href: '/review',
      kind: 'Review',
    });
  for (const [index, course] of courses.entries()) {
    const topics = (
      await Promise.all(
        course.units.map((unit) => getTopics(course, unit.number)),
      )
    ).flat();
    const started = new Set(startedByCourse[index]);
    const cards = topics.flatMap((topic) =>
      (topic.flashcards ?? []).map((card) => card.id),
    );
    const progress = await progressFor(user.id, course.slug, cards);
    const dueCardIds = new Set(
      progress
        .filter((card) => card.dueAt instanceof Date && card.dueAt <= today)
        .map((card) => card.cardId),
    );
    const dueCount = dueCardIds.size;
    if (dueCount > 0)
      items.push({
        date: today,
        course: course.title,
        title: `Review ${dueCount} flashcards`,
        detail: 'Cards due today',
        href: `/c/${course.slug}/flashcards`,
        kind: 'Flashcards',
      });
    const unseen = topics.filter((topic) => !started.has(topic.id));
    unseen.slice(0, 7).forEach((topic, day) => {
      const date = new Date(today);
      date.setDate(today.getDate() + day);
      items.push({
        date,
        course: course.title,
        title: topic.title,
        detail: `Unit ${topic.id.split('.')[0]}`,
        href: `/c/${course.slug}/u/${topic.id.split('.')[0]}/t/${topic.id}`,
        kind: 'Learn',
      });
    });
    const examDate = new Date(`${course.exam.date}T12:00:00`);
    if (examDate > today)
      items.push({
        date: new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate() + 6,
        ),
        course: course.title,
        title: 'Take a mock exam',
        detail: 'Practice under timed conditions',
        href: `/c/${course.slug}/mock-exam`,
        kind: 'Mock exam',
      });
  }
  const visible = items
    .filter((item) => item.date <= week)
    .sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() || a.course.localeCompare(b.course),
    );
  const todayItems = visible.filter((item) => sameDay(item.date, today));
  const weekItems = visible.filter((item) => !sameDay(item.date, today));
  return (
    <div className="mx-auto max-w-4xl">
      <Breadcrumbs items={[{ label: 'Today', href: '/' }, { label: 'Plan' }]} />
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Study plan</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          A short list of next steps across all your courses. Started topics
          stay off the new-topic list.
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
function humanDate(date: Date) {
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
