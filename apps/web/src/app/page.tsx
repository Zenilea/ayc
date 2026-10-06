import Link from 'next/link';
import { getTopic, getTopics, loadCourses } from '@ayc/content';
import {
  attemptsPerDay,
  ensureUser,
  localDayKey,
  latestWrongAttempts,
  progressFor,
  queueCounts,
  recentTopics,
  startedTopicIds,
} from '@ayc/db';
import { CourseCard } from '@/components/CourseCard';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DailyGoal } from '@/components/DailyGoal';
import { ExamCountdown } from '@/components/ExamCountdown';
import { identity } from '@/lib/auth';
import { summarizeStreak } from '@/lib/streak';
import { unitProgressFor } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const now = new Date();
  const [recent, daily, queue, mistakes] = await Promise.all([
    recentTopics(user.id, 1),
    attemptsPerDay(user.id),
    queueCounts(user.id, now),
    latestWrongAttempts(user.id),
  ]);
  const latest = recent[0];
  const latestCourse = courses.find((course) => course.slug === latest?.course);
  const latestTopic =
    latest && latestCourse
      ? await getTopic(latestCourse, latest.topicId)
      : undefined;
  const streak = summarizeStreak(daily, localDayKey(now));
  const started = await Promise.all(
    courses.map((course) => startedTopicIds(user.id, course.slug)),
  );
  const todayTopics = await Promise.all(
    courses.map(async (course, index) => {
      const seen = new Set(started[index]);
      const topics = (
        await Promise.all(
          course.units.map((unit) => getTopics(course, unit.number)),
        )
      ).flat();
      const topic = topics.find((item) => !seen.has(item.id));
      return topic
        ? { course, topic, unit: Number(topic.id.split('.')[0]) }
        : null;
    }),
  );
  const flashcards = await Promise.all(
    courses.map(async (course) => {
      const topics = (
        await Promise.all(
          course.units.map((unit) => getTopics(course, unit.number)),
        )
      ).flat();
      const cards = topics.flatMap((topic) => topic.flashcards ?? []);
      const saved = await progressFor(
        user.id,
        course.slug,
        cards.map((card) => card.id),
      );
      const savedById = new Map(saved.map((row) => [row.cardId, row]));
      return {
        course,
        due: cards.filter((card) => {
          const row = savedById.get(card.id);
          return row ? row.dueAt <= now : false;
        }).length,
      };
    }),
  );
  const courseMastery = await Promise.all(
    courses.map(async (course) => {
      const units = await unitProgressFor(course);
      const total = units.reduce((sum, unit) => sum + unit.total, 0);
      return [
        course.slug,
        total
          ? Math.round(
              units.reduce((sum, unit) => sum + unit.value * unit.total, 0) /
                total,
            )
          : 0,
      ] as const;
    }),
  );
  const mastery = new Map(courseMastery);
  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-4xl font-extrabold">Today</h1>
        <p className="mt-2 text-muted">
          A clear next step for each course you are studying.
        </p>
      </header>
      <section aria-labelledby="continue-heading">
        <h2
          id="continue-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Continue where you left off
        </h2>
        <Card className="p-5 sm:p-6">
          {latest ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm text-muted">
                  {courses.find((course) => course.slug === latest.course)
                    ?.title ?? latest.course}
                </p>
                <p className="mt-1 font-display text-xl font-bold">
                  {latestTopic?.title ?? `Topic ${latest.topicId}`}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {latestCourse?.title ?? latest.course} · answered{' '}
                  {timeAgo(latest.lastAnsweredAt)}
                </p>
              </div>
              <Button
                href={`/c/${latest.course}/u/${latest.topicId.split('.')[0]}/t/${latest.topicId}/practice`}
              >
                Keep practising
              </Button>
            </div>
          ) : (
            <p className="text-muted">
              Choose a course below and start with any topic.
            </p>
          )}
        </Card>
      </section>
      <section aria-labelledby="due-heading">
        <h2
          id="due-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Due today
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <DueCard count={queue.due} label="missed questions" href="/review" />
          <DueCard
            count={mistakes.length}
            label="mistake notebook"
            href="/me/mistakes"
          />
          {flashcards.map(({ course, due }) => (
            <DueCard
              key={course.slug}
              count={due}
              label={`${course.title} flashcards`}
              accessibleName={`${course.title} flashcards, ${due} due`}
              href={`/c/${course.slug}/flashcards`}
            />
          ))}
        </div>
      </section>
      <section aria-labelledby="today-plan-heading">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2
            id="today-plan-heading"
            className="font-display text-2xl font-extrabold"
          >
            Today’s plan
          </h2>
          <Link className="text-sm font-semibold underline" href="/plan">
            See this week
          </Link>
        </div>
        <ul className="space-y-2">
          {queue.due > 0 && (
            <PlanItem
              href="/review"
              title={`Review ${queue.due} missed ${queue.due === 1 ? 'question' : 'questions'}`}
              detail="Short recall practice"
            />
          )}
          {flashcards
            .filter((item) => item.due > 0)
            .map(({ course, due }) => (
              <PlanItem
                key={`cards/${course.slug}`}
                href={`/c/${course.slug}/flashcards`}
                title={`Review ${due} flashcards`}
                detail={course.title}
              />
            ))}
          {todayTopics
            .filter((item): item is NonNullable<typeof item> => item !== null)
            .slice(0, 4)
            .map(({ course, topic, unit }) => (
              <PlanItem
                key={`${course.slug}/${topic.id}`}
                href={`/c/${course.slug}/u/${unit}/t/${topic.id}`}
                title={topic.title}
                detail={course.title}
              />
            ))}
          {todayTopics.every((item) => item === null) && (
            <PlanItem
              href="/plan"
              title="Take a practice exam"
              detail="You have started every topic"
            />
          )}
        </ul>
      </section>
      <DailyGoal summary={streak} />
      <ExamCountdown courses={courses} now={now} />
      <section id="courses" aria-labelledby="courses-heading">
        <h2
          id="courses-heading"
          className="mb-4 font-display text-2xl font-extrabold"
        >
          Your courses
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {courses.map((course) => (
            <CourseCard
              key={course.slug}
              course={course}
              mastery={mastery.get(course.slug) ?? 0}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function DueCard({
  count,
  label,
  accessibleName,
  href,
}: {
  count: number;
  label: string;
  accessibleName?: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      aria-label={accessibleName}
      className="rounded-panel border border-line bg-paper p-4 hover:border-ink"
    >
      <p className="font-display text-2xl font-extrabold">{count}</p>
      <p className="text-sm text-muted">{label}</p>
    </Link>
  );
}

function PlanItem({
  href,
  title,
  detail,
}: {
  href: string;
  title: string;
  detail: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-panel border border-line bg-paper px-4 py-2"
      >
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{detail}</span>
      </Link>
    </li>
  );
}

function timeAgo(when: Date): string {
  const seconds = Math.max(0, Math.round((Date.now() - when.getTime()) / 1000));
  if (seconds < 90) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
