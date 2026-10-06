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
import { courseMasteryPercent, courseTopicProgress } from '@/lib/progress';
import { selectFlashcardQueue } from '@/lib/flashcards';
import { buildCourseSchedule } from '@/lib/plan';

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
  const todayTopics = (
    await Promise.all(
      courses.map(async (course) => {
        const topics = (
          await Promise.all(
            course.units.map((unit) => getTopics(course, unit.number)),
          )
        ).flat();
        const progress = await courseTopicProgress(course);
        const mastery = new Map(
          progress.map((item) => [item.topicId, item.mastery]),
        );
        const topicStarted = new Map(
          progress.map((item) => [item.topicId, item.started]),
        );
        const planItems = buildCourseSchedule(
          {
            slug: course.slug,
            title: course.title,
            examDate: course.exam.date,
          },
          topics.map((topic) => {
            const unit = Number(topic.id.split('.')[0]);
            return {
              id: topic.id,
              title: topic.title,
              unit,
              unitTitle:
                course.units.find((item) => item.number === unit)?.title ?? '',
              mastered: (mastery.get(topic.id) ?? 0) >= 1,
              started: topicStarted.get(topic.id),
              mastery: mastery.get(topic.id) ?? 0,
            };
          }),
          now,
        );
        const planned = planItems.find(
          (item) =>
            item.kind === 'Learn' &&
            item.date.toDateString() === now.toDateString(),
        );
        const topic = topics.find((item) => item.id === planned?.topicId);
        return topic
          ? { course, topic, unit: Number(topic.id.split('.')[0]) }
          : null;
      }),
    )
  ).sort((left, right) =>
    (left?.course.title ?? '').localeCompare(right?.course.title ?? ''),
  );
  const firstTodayTopic = todayTopics.find(
    (item): item is NonNullable<typeof item> => item !== null,
  );
  const flashcards = await Promise.all(
    courses.map(async (course, index) => {
      const topics = (
        await Promise.all(
          course.units.map((unit) => getTopics(course, unit.number)),
        )
      ).flat();
      const cards = topics.flatMap((topic) =>
        (topic.flashcards ?? []).map((card) => ({
          ...card,
          topicId: topic.id,
        })),
      );
      const saved = await progressFor(
        user.id,
        course.slug,
        cards.map((card) => card.id),
      );
      const cardQueue = selectFlashcardQueue(
        cards,
        saved,
        new Set(started[index]),
        now,
      );
      return {
        course,
        due: cardQueue.dueCount,
        new: cardQueue.newCount,
      };
    }),
  );
  const todayFlashcards = flashcards
    .filter((item) => item.due + item.new > 0)
    .sort((left, right) => left.course.title.localeCompare(right.course.title));
  const nextFlashcardDeck = todayFlashcards[0];
  const continueSuggestion =
    queue.due > 0
      ? {
          title: `Review ${queue.due} missed ${queue.due === 1 ? 'question' : 'questions'}`,
          course: 'All courses',
          href: '/review',
          action: 'Review now',
        }
      : nextFlashcardDeck
        ? {
            title: `Review ${nextFlashcardDeck.new} new, ${nextFlashcardDeck.due} due flashcards`,
            course: nextFlashcardDeck.course.title,
            href: `/c/${nextFlashcardDeck.course.slug}/flashcards`,
            action: 'Open flashcards',
          }
        : firstTodayTopic
          ? {
              title: firstTodayTopic.topic.title,
              course: firstTodayTopic.course.title,
              href: `/c/${firstTodayTopic.course.slug}/u/${firstTodayTopic.unit}/t/${firstTodayTopic.topic.id}`,
              action: 'Start today’s topic',
            }
          : null;
  const resumeHref = latest
    ? `/c/${latest.course}/u/${latest.topicId.split('.')[0]}/t/${latest.topicId}/practice`
    : null;
  const resumeTitle = latestTopic?.title ?? `Topic ${latest?.topicId ?? ''}`;
  const planHref = continueSuggestion?.href.replace(/\/practice$/, '');
  const resumeTopicHref = resumeHref?.replace(/\/practice$/, '');
  const hasDifferentPlanSuggestion =
    Boolean(latest && continueSuggestion) && planHref !== resumeTopicHref;
  const courseMastery = await Promise.all(
    courses.map(
      async (course) =>
        [course.slug, await courseMasteryPercent(course)] as const,
    ),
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
          {latest || continueSuggestion ? (
            <div className="space-y-4">
              {latest ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="mt-1 font-display text-xl font-bold">
                      {resumeTitle}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {latestCourse?.title ?? latest.course} · answered{' '}
                      {timeAgo(latest.lastAnsweredAt)}
                    </p>
                  </div>
                  <Button href={resumeHref ?? '/plan'}>Keep practising</Button>
                </div>
              ) : continueSuggestion ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="mt-1 font-display text-xl font-bold">
                      {continueSuggestion.title}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {continueSuggestion.course}
                    </p>
                  </div>
                  <Button href={continueSuggestion.href}>
                    {continueSuggestion.action}
                  </Button>
                </div>
              ) : null}
              {hasDifferentPlanSuggestion && continueSuggestion && (
                <p className="border-t border-line pt-3 text-sm text-muted">
                  Next in your plan:{' '}
                  <Link
                    href={continueSuggestion.href}
                    className="font-semibold text-ink underline underline-offset-2"
                  >
                    {continueSuggestion.title}
                  </Link>
                </p>
              )}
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
          {flashcards.map(({ course, due, new: newCount }) => (
            <DueCard
              key={course.slug}
              count={`${newCount} new, ${due} due`}
              label={`${course.title} flashcards`}
              accessibleName={`${course.title} flashcards, ${newCount} new, ${due} due`}
              href={`/c/${course.slug}/flashcards`}
            />
          ))}
        </div>
      </section>
      <section aria-label="Mistake notebook">
        <Link
          href="/me/mistakes"
          className="inline-flex min-h-11 items-center rounded-control border border-line bg-paper px-4 text-sm font-semibold hover:border-ink"
        >
          Mistake notebook ({mistakes.length})
        </Link>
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
          {todayFlashcards.map(({ course, due, new: newCount }) => (
            <PlanItem
              key={`cards/${course.slug}`}
              href={`/c/${course.slug}/flashcards`}
              title={`Review ${newCount} new, ${due} due flashcards`}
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
      <p className="text-sm text-muted">
        Mastery: questions answered correctly out of the topic&apos;s question
        bank.
      </p>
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
  count: number | string;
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
