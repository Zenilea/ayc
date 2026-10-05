import Link from 'next/link';
import { getTopic, loadCourses } from '@ayc/content';
import { attemptsPerDay, ensureUser, localDayKey, recentTopics } from '@ayc/db';
import { CourseCard } from '@/components/CourseCard';
import { Card } from '@/components/ui/card';
import { DailyGoal } from '@/components/DailyGoal';
import { ExamCountdown } from '@/components/ExamCountdown';
import { identity } from '@/lib/auth';
import { summarizeStreak } from '@/lib/streak';

export const dynamic = 'force-dynamic';

/** "3 days ago", "an hour ago", and so on, without pulling in a date library. */
function ago(when: Date): string {
  const seconds = Math.max(0, Math.round((Date.now() - when.getTime()) / 1000));
  if (seconds < 90) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}

export default async function HomePage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const recent = await recentTopics(user.id, 3);
  const now = new Date();
  const summary = summarizeStreak(
    await attemptsPerDay(user.id),
    localDayKey(now),
  );
  const titles = new Map(courses.map((course) => [course.slug, course.title]));
  const [latest, ...earlier] = recent;
  const latestUnit = latest?.topicId.split('.')[0];
  const latestTopic = latest
    ? await getTopic(latest.course, latest.topicId)
    : undefined;
  return (
    <div className="space-y-12 sm:space-y-16">
      <section
        className="relative overflow-hidden rounded-card border border-line bg-paper px-6 py-10 shadow-card sm:px-10 sm:py-14"
        aria-labelledby="home-title"
      >
        <div className="relative z-10 max-w-2xl">
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-course-physics-tint px-3 py-1.5 text-sm font-bold text-ink">
            <span
              className="size-2 rounded-full bg-course-physics"
              aria-hidden="true"
            />
            A friendly place to learn
          </p>
          <h1
            id="home-title"
            className="font-display text-4xl font-extrabold tracking-tight sm:text-6xl"
          >
            Ace Your Classes
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-8 text-muted">
            Build confidence one clear idea and one small win at a time.
          </p>
          <a
            href="#courses"
            className="mt-7 inline-flex min-h-12 items-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700"
          >
            Pick a course
            <span className="ml-3" aria-hidden="true">
              ↓
            </span>
          </a>
        </div>
        <div
          className="pointer-events-none absolute -right-12 -top-10 hidden size-72 rounded-full border-[28px] border-course-psychology-tint sm:block"
          aria-hidden="true"
        >
          <div className="absolute inset-8 rounded-full border-[18px] border-course-biology-tint" />
        </div>
      </section>
      <section id="courses" aria-labelledby="courses-title">
        <div className="mb-5">
          <p className="text-sm font-bold uppercase tracking-wider text-muted">
            Choose your next step
          </p>
          <h2
            id="courses-title"
            className="mt-1 font-display text-2xl font-extrabold sm:text-3xl"
          >
            Pick a course
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {courses.map((course) => (
            <CourseCard key={course.slug} course={course} />
          ))}
        </div>
      </section>
      <section aria-label="Daily goal" className="max-w-xl">
        <DailyGoal summary={summary} />
      </section>
      <ExamCountdown courses={courses} now={now} />
      <section aria-labelledby="continue-title">
        <Card className="border-0 bg-soft p-6 shadow-none sm:p-7">
          {!latest ? (
            <>
              <h2
                id="continue-title"
                className="font-display text-xl font-extrabold"
              >
                Start anywhere
              </h2>
              <p className="mt-2 text-sm text-muted">
                Answer a question in any topic and this page will remember where
                you left off.
              </p>
              <Link
                href="/me"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-2 hover:text-ink"
              >
                See your learning space
              </Link>
            </>
          ) : (
            <>
              <p className="text-sm font-bold text-muted">
                Pick up where you left off
              </p>
              <h2
                id="continue-title"
                className="mt-1 font-display text-xl font-extrabold"
              >
                {latestTopic?.title ?? `Topic ${latest.topicId}`}
              </h2>
              <p className="mt-2 text-sm text-muted">
                {titles.get(latest.course) ?? latest.course} · Unit {latestUnit}{' '}
                · answered {ago(latest.lastAnsweredAt)}
              </p>
              <Link
                href={`/c/${latest.course}/u/${latestUnit}/t/${latest.topicId}/practice`}
                className="mt-4 inline-flex min-h-12 items-center justify-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700"
              >
                Keep practising
                <span className="ml-2" aria-hidden="true">
                  →
                </span>
              </Link>
              {earlier.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {earlier.map((item) => (
                    <li key={`${item.course}/${item.topicId}`}>
                      <Link
                        href={`/c/${item.course}/u/${item.topicId.split('.')[0]}/t/${item.topicId}`}
                        className="min-h-11 py-2 font-semibold underline underline-offset-2 hover:text-ink"
                      >
                        {titles.get(item.course) ?? item.course} {item.topicId}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      href="/me"
                      className="min-h-11 py-2 font-semibold underline underline-offset-2 hover:text-ink"
                    >
                      All progress
                    </Link>
                  </li>
                </ul>
              )}
            </>
          )}
        </Card>
      </section>
    </div>
  );
}
