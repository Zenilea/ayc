import Link from 'next/link';
import {
  getCourseTopics,
  getQuestions,
  loadCourses,
  unitOf,
} from '@ayc/content';
import {
  attemptsPerDay,
  ensureUser,
  insightAttempts,
  localDayKey,
  queueCounts,
  latestWrongAttempts,
} from '@ayc/db';
import { DailyGoal } from '@/components/DailyGoal';
import { StreakCard } from '@/components/StreakCard';
import { LearningProgress } from '@/components/LearningProgress';
import { Progress } from '@/components/ui/progress';
import { loadReviewBank } from '@/lib/review/queue';
import { identity } from '@/lib/auth';
import {
  accuracyByCourse,
  accuracyByDifficulty,
  accuracyByUnit,
  activityWindow,
} from '@/lib/insights';
import { summarizeStreak } from '@/lib/streak';
import {
  courseMasteryPercent,
  courseTopicProgress,
  startedTopicCount,
} from '@/lib/progress';

export const dynamic = 'force-dynamic';

export default async function MePage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const { questionIds } = await loadReviewBank(courses);
  const [days, savedAttempts, review, mistakes] = await Promise.all([
    attemptsPerDay(user.id),
    insightAttempts(user.id),
    queueCounts(user.id, questionIds),
    latestWrongAttempts(user.id, questionIds),
  ]);
  const courseStudyRows = await Promise.all(
    courses.map(async (course) => {
      const topics = await getCourseTopics(course);
      const progress = await courseTopicProgress(course, user.id, topics);
      return [course.slug, { topics, progress }] as const;
    }),
  );
  const topicProgress = new Map(
    courseStudyRows.map(([slug, study]) => [slug, study.progress]),
  );
  const rows = courses.map((course) => {
    const progress = topicProgress.get(course.slug) ?? [];
    return {
      course,
      started: startedTopicCount(progress),
      mastery: courseMasteryPercent(progress),
    };
  });
  const started = rows.reduce((sum, row) => sum + row.started, 0);
  const courseCount = rows.filter((row) => row.started > 0).length;
  const overallMastery = courseCount
    ? Math.round(
        rows
          .filter((row) => row.started > 0)
          .reduce((sum, row) => sum + row.mastery, 0) / courseCount,
      )
    : 0;
  const summary = summarizeStreak(days, localDayKey(new Date()));
  const window = activityWindow(days, new Date());
  const questionMeta = new Map<
    string,
    { kind: 'mcq' | 'frq'; difficulty: 1 | 2 | 3 }
  >();
  const topicsByCourse = new Map(
    courseStudyRows.map(([slug, study]) => [slug, study.topics]),
  );
  const metadata = await Promise.all(
    courses.flatMap((course) =>
      (topicsByCourse.get(course.slug) ?? []).map(async (topic) =>
        (await getQuestions(course, topic.id)).map((question) => ({
          key: `${course.slug}/${question.id}`,
          kind: question.kind,
          difficulty: question.difficulty,
        })),
      ),
    ),
  );
  for (const group of metadata)
    for (const question of group)
      questionMeta.set(question.key, {
        kind: question.kind,
        difficulty: question.difficulty,
      });
  const accuracyFacts = savedAttempts.flatMap((attempt) => {
    const meta = questionMeta.get(`${attempt.course}/${attempt.questionId}`);
    const course = courses.find((item) => item.slug === attempt.course);
    return meta && course
      ? [
          {
            course: course.slug,
            unit: unitOf(attempt.topicId),
            difficulty: meta.difficulty,
            correct: attempt.correct,
            kind: meta.kind,
          },
        ]
      : [];
  });
  const byCourse = accuracyByCourse(accuracyFacts);
  const byUnit = accuracyByUnit(accuracyFacts);
  const byDifficulty = accuracyByDifficulty(accuracyFacts);
  const weakest = courses
    .flatMap((course) => {
      const topics = new Map(
        (topicsByCourse.get(course.slug) ?? []).map((topic) => [
          topic.id,
          topic,
        ]),
      );
      return (topicProgress.get(course.slug) ?? [])
        .filter((progress) => progress.started)
        .flatMap((progress) => {
          const topic = topics.get(progress.topicId);
          return topic ? [{ course, topic, mastery: progress.mastery }] : [];
        });
    })
    .sort(
      (a, b) =>
        a.mastery - b.mastery ||
        a.course.title.localeCompare(b.course.title) ||
        a.topic.id.localeCompare(b.topic.id, undefined, { numeric: true }),
    )
    .slice(0, 5);
  const maxActivity = Math.max(1, ...window.map((day) => day.count));

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">My learning</h1>
      </header>

      <section
        aria-label="Streak and daily goal"
        className="mb-8 grid gap-3 sm:grid-cols-2"
      >
        <StreakCard summary={summary} hasHistory={days.length > 0} />
        <DailyGoal summary={summary} />
      </section>
      <Link
        href="/me/mistakes"
        className={[
          'mb-8 inline-flex min-h-11 items-center rounded-control border',
          'border-line bg-paper px-4 text-sm font-semibold hover:border-ink',
        ].join(' ')}
      >
        Mistakes to revisit ({mistakes.length})
      </Link>

      <LearningProgress
        rows={rows}
        started={started}
        overallMastery={overallMastery}
      />

      <section aria-labelledby="accuracy-heading" className="mb-8">
        <h2
          id="accuracy-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Accuracy
        </h2>
        {byCourse.some((row) => row.total > 0) ? (
          <>
            <h3 className="mb-2 font-semibold">By course and unit</h3>
            <ul className="mb-6 space-y-2">
              {byCourse.map((row) => {
                const course = courses.find((item) => item.slug === row.course);
                return (
                  <li
                    key={row.key}
                    className="rounded-control border border-line bg-paper p-3"
                  >
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="font-semibold">
                        {course?.title ?? row.course}
                      </span>
                      <span>
                        {row.correct}/{row.total} correct ({row.percent}%)
                      </span>
                    </div>
                    {byUnit
                      .filter(
                        (unit) => unit.course === row.course && unit.total > 0,
                      )
                      .map((unit) => (
                        <p
                          key={unit.key}
                          className="mt-2 flex justify-between gap-2 pl-3 text-sm text-muted"
                        >
                          <span>Unit {unit.unit}</span>
                          <span>
                            {unit.correct}/{unit.total} ({unit.percent}%)
                          </span>
                        </p>
                      ))}
                  </li>
                );
              })}
            </ul>
            <h3 className="mb-2 font-semibold">By difficulty</h3>
            <ul className="grid gap-2 sm:grid-cols-3">
              {byDifficulty.map((row) => (
                <li
                  key={row.key}
                  className="rounded-control border border-line bg-paper p-3 text-sm"
                >
                  <span className="font-semibold">Difficulty {row.key}</span>
                  <p className="mt-1 text-muted">
                    {row.correct}/{row.total} correct ({row.percent}%)
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="rounded-control border border-line bg-paper p-4 text-sm text-muted">
            Accuracy appears after you answer multiple-choice questions. Free
            responses are not graded here.
          </p>
        )}
      </section>

      <section aria-labelledby="activity-heading" className="mb-8">
        <h2
          id="activity-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Last 14 days
        </h2>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {window.map((day) => (
            <li
              key={day.day}
              className="rounded-control border border-line bg-paper p-3"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>{day.label}</span>
                <span className="font-semibold">{day.count}</span>
              </div>
              <Progress
                value={day.count}
                max={maxActivity}
                label={`${day.label}: ${day.count} ${
                  day.count === 1 ? 'answer' : 'answers'
                }`}
                className="mt-2 w-full"
              />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="next-heading" className="mb-8">
        <h2
          id="next-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Practise these next
        </h2>
        {weakest.length ? (
          <ul className="space-y-2">
            {weakest.map(({ course, topic, mastery }) => (
              <li key={`${course.slug}/${topic.id}`}>
                <Link
                  href={`/c/${course.slug}/u/${unitOf(topic.id)}/t/${topic.id}/practice`}
                  className={[
                    'flex min-h-12 flex-wrap items-center justify-between gap-2',
                    'rounded-control border border-line bg-paper px-4 py-2 hover:border-ink',
                  ].join(' ')}
                >
                  <span className="font-semibold">
                    {topic.title}
                    <span className="ml-2 text-sm font-normal text-muted">
                      {course.title}
                    </span>
                  </span>
                  <span className="text-sm text-muted">
                    {Math.round(mastery * 100)}% mastery
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm leading-6 text-muted">
            Answer a question to get a short list of topics to revisit.
          </p>
        )}
        <Link
          href="/review"
          className={[
            'mt-4 inline-flex min-h-11 items-center rounded-control border',
            'border-line bg-paper px-4 text-sm font-semibold hover:border-ink',
          ].join(' ')}
        >
          {review.due} review {review.due === 1 ? 'card' : 'cards'} due
        </Link>
      </section>
    </div>
  );
}
