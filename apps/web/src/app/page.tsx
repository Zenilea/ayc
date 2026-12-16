import Link from 'next/link';
import { loadCourses, unitOf } from '@ayc/content';
import {
  attemptsPerDay,
  ensureUser,
  localDayKey,
  latestWrongAttempts,
  queueCounts,
  recentTopics,
} from '@ayc/db';
import { CourseCard } from '@/components/CourseCard';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DailyGoal } from '@/components/DailyGoal';
import { ExamCountdown } from '@/components/ExamCountdown';
import { loadReviewBank } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import { summarizeStreak } from '@/lib/streak';
import { courseMasteryPercent } from '@/lib/progress';
import { buildStudySchedule } from '@/lib/plan';
import { loadStudyState } from '@/lib/study-state';
import { pluralize } from '@/lib/plural';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const { questionIds } = await loadReviewBank(courses);
  const now = new Date();
  const [recent, daily, queue, mistakes] = await Promise.all([
    recentTopics(user.id, 1),
    attemptsPerDay(user.id),
    queueCounts(user.id, questionIds, now),
    latestWrongAttempts(user.id, questionIds),
  ]);
  const latest = recent[0];
  const latestCourse = courses.find((course) => course.slug === latest?.course);
  const streak = summarizeStreak(daily, localDayKey(now));
  const studyStates = await Promise.all(
    courses.map((course) => loadStudyState(user, course, now)),
  );
  const latestTopic =
    latest && latestCourse
      ? studyStates[courses.indexOf(latestCourse)]?.topics.find(
          (topic) => topic.id === latest.topicId,
        )
      : undefined;
  const flashcards = courses.map((course, index) => ({
    course,
    due: studyStates[index]!.flashcardQueue.dueCount,
    new: studyStates[index]!.flashcardQueue.newCount,
  }));
  const todayFlashcards = flashcards
    .filter((item) => item.due + item.new > 0)
    .sort((left, right) => left.course.title.localeCompare(right.course.title));
  const nextFlashcardDeck = todayFlashcards[0];
  const planItems = buildStudySchedule(
    courses.map((course, index) => ({
      course,
      topics: studyStates[index]!.topics,
      flashcards: {
        newCount: studyStates[index]!.flashcardQueue.newCount,
        dueCount: studyStates[index]!.flashcardQueue.dueCount,
      },
    })),
    queue.due,
    now,
  );
  const todayItems = planItems.filter(
    (item) =>
      item.date.toDateString() === now.toDateString() &&
      item.kind !== 'Flashcards',
  );
  const firstTodayItem = todayItems[0];
  const firstTodayCourse = courses.find(
    (course) => course.title === firstTodayItem?.course,
  );
  const firstTodayTopic = firstTodayItem?.topicId
    ? {
        course: firstTodayCourse,
        topic: studyStates[courses.indexOf(firstTodayCourse!)]?.topics.find(
          (topic) => topic.id === firstTodayItem.topicId,
        ),
        unit: unitOf(firstTodayItem.topicId),
      }
    : null;
  const flashcardTitle = nextFlashcardDeck
    ? `Review ${pluralize(nextFlashcardDeck.new, 'new card')}, ${pluralize(nextFlashcardDeck.due, 'due card')}`
    : '';
  const continueSuggestion =
    firstTodayItem?.kind === 'Review' || firstTodayItem?.kind === 'Mock exam'
      ? {
          title: firstTodayItem.title,
          course: firstTodayItem.course,
          href: firstTodayItem.href,
          action:
            firstTodayItem.kind === 'Review' ? 'Review now' : 'Start mock exam',
        }
      : firstTodayTopic?.topic && firstTodayTopic.course
        ? {
            title: firstTodayTopic.topic.title,
            course: firstTodayTopic.course.title,
            href: `/c/${firstTodayTopic.course.slug}/u/${firstTodayTopic.unit}/t/${firstTodayTopic.topic.id}`,
            action: 'Start today’s topic',
          }
        : nextFlashcardDeck
          ? {
              title: flashcardTitle,
              course: nextFlashcardDeck.course.title,
              href: `/c/${nextFlashcardDeck.course.slug}/flashcards`,
              action: 'Open flashcards',
            }
          : null;
  const resumeHref = latest
    ? `/c/${latest.course}/u/${unitOf(latest.topicId)}/t/${latest.topicId}/practice`
    : null;
  const resumedTopicHref = resumeHref?.replace(/\/practice$/, '');
  const resumeTitle = latestTopic?.title ?? `Topic ${latest?.topicId ?? ''}`;
  const hasDifferentPlanSuggestion =
    Boolean(latest && continueSuggestion) &&
    continueSuggestion?.href !== resumedTopicHref;
  const courseMastery = courses.map(
    (course, index) =>
      [
        course.slug,
        courseMasteryPercent(studyStates[index]!.progress),
      ] as const,
  );
  const mastery = new Map(courseMastery);
  return (
    <div className="space-y-4 sm:space-y-8">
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
      <section aria-label="Due today overview">
        <h2
          id="due-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Due today
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <DueCard
            label={pluralize(
              queue.due,
              'missed question due',
              'missed questions due',
            )}
            href="/review"
          />
          <FlashcardSummary
            flashcards={flashcards}
            mistakeCount={mistakes.length}
          />
        </div>
      </section>
      <details
        aria-label="More for today"
        className="home-secondary rounded-panel border border-line bg-paper p-4"
      >
        <summary className="min-h-11 cursor-pointer font-display text-lg font-extrabold">
          More for today
        </summary>
        <div className="mt-4 space-y-6">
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
              {todayItems.slice(0, 4).map((item) => (
                <PlanItem
                  key={`${item.kind}/${item.course}/${item.title}`}
                  href={item.href}
                  title={item.title}
                  detail={item.course}
                />
              ))}
              {todayItems.length === 0 && (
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
        </div>
      </details>
      <section id="courses" aria-labelledby="courses-heading">
        <h2
          id="courses-heading"
          className="mb-4 font-display text-2xl font-extrabold"
        >
          Your courses
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {courses.map((course) => (
            <CourseCard
              key={course.slug}
              course={course}
              mastery={mastery.get(course.slug) ?? 0}
              compact
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function DueCard({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className="rounded-panel border border-line bg-paper p-4 hover:border-ink"
    >
      <p className="font-display text-xl font-extrabold">{label}</p>
    </Link>
  );
}

function FlashcardSummary({
  flashcards,
  mistakeCount,
}: {
  flashcards: Array<{
    course: { slug: string; title: string };
    due: number;
    new: number;
  }>;
  mistakeCount: number;
}) {
  const totalNew = flashcards.reduce((total, item) => total + item.new, 0);
  const totalDue = flashcards.reduce((total, item) => total + item.due, 0);
  return (
    <section
      aria-label="Flashcard and mistake counts"
      className="rounded-panel border border-line bg-paper p-4"
    >
      <p className="font-display text-xl font-extrabold">
        {pluralize(totalNew, 'new card')}, {pluralize(totalDue, 'due card')}
      </p>
      <ul className="mt-2 space-y-1 text-sm">
        {flashcards.map(({ course, due, new: newCount }) => (
          <li key={course.slug}>
            <Link
              href={`/c/${course.slug}/flashcards`}
              aria-label={flashcardLinkLabel(course.title, newCount, due)}
              className="font-semibold underline underline-offset-2"
            >
              {course.title}
            </Link>
            <span className="text-muted">
              {' · '}
              {pluralize(newCount, 'new card')}, {pluralize(due, 'due card')}
            </span>
          </li>
        ))}
      </ul>
      <Link
        href="/me/mistakes"
        className="mt-2 inline-flex min-h-8 items-center text-sm font-semibold underline underline-offset-2"
      >
        Mistake notebook: {pluralize(mistakeCount, 'saved question')}
      </Link>
    </section>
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
        className={[
          'flex min-h-12 flex-wrap items-center justify-between gap-2',
          'rounded-panel border border-line bg-paper px-4 py-2',
        ].join(' ')}
      >
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{detail}</span>
      </Link>
    </li>
  );
}

function flashcardLinkLabel(course: string, newCount: number, due: number) {
  return `${course} flashcards, ${pluralize(newCount, 'new card')}, ${pluralize(due, 'due card')}`;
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
