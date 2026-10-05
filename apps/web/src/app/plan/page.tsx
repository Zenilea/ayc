import Link from 'next/link';
import { getQuestions, getTopics, loadCourses } from '@ayc/content';
import { courseLatestAttempts, ensureUser } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { identity } from '@/lib/auth';
import { topicMastery } from '@/lib/progress';
import { makeCoursePlan, type PlanTopic } from '@/lib/plan';

export const dynamic = 'force-dynamic';

export default async function PlanPage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const today = new Date();
  const plans = await Promise.all(
    courses.map(async (course) => {
      const latest = await courseLatestAttempts(user.id, course.slug);
      const correctByTopic = new Map<string, Set<string>>();
      for (const attempt of latest) {
        if (attempt.correct !== true) continue;
        const correct =
          correctByTopic.get(attempt.topicId) ?? new Set<string>();
        correct.add(attempt.questionId);
        correctByTopic.set(attempt.topicId, correct);
      }
      const topicGroups = await Promise.all(
        course.units.map(async (unit) =>
          Promise.all(
            (await getTopics(course, unit.number)).map(async (topic) => {
              const bank = (await getQuestions(course, topic.id))
                .filter((question) => question.kind === 'mcq')
                .map((question) => question.id);
              const mastery = topicMastery(
                bank,
                correctByTopic.get(topic.id) ?? new Set(),
              );
              return {
                id: topic.id,
                title: topic.title,
                unit: unit.number,
                unitTitle: unit.title,
                mastery,
                mastered: mastery === 1,
              };
            }),
          ),
        ),
      );
      const topics: PlanTopic[] = topicGroups.flat();
      return { course, plan: makeCoursePlan(topics, course.exam.date, today) };
    }),
  );

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Study plan</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          A weekly route through the topics, with the final two weeks set aside
          for mock exams and review.
        </p>
      </header>
      <div className="space-y-4">
        {plans.map(({ course, plan }) => (
          <section
            key={course.slug}
            aria-labelledby={`plan-${course.slug}`}
            className={`course-${course.slug} rounded-panel border border-line bg-paper p-5 sm:p-6`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id={`plan-${course.slug}`}
                  className="font-display text-2xl font-extrabold"
                >
                  {course.title}
                </h2>
                <p className="mt-2 text-sm text-muted">
                  Exam {course.exam.date} ·{' '}
                  {plan.daysLeft < 0 ? 'passed' : `${plan.daysLeft} days left`}
                </p>
              </div>
              <p className="rounded-control bg-soft px-3 py-2 text-sm font-semibold">
                {plan.mastered} of {plan.total} topics mastered
              </p>
            </div>
            {plan.status === 'review' ? (
              <div className="mt-5">
                <h3 className="font-display text-lg font-bold">Review time</h3>
                <p className="mt-1 leading-6 text-muted">
                  The exam is less than 14 days away. Use this time for mock
                  exams and review, starting with your weakest topics.
                </p>
                {plan.weakest.length ? (
                  <ul className="mt-3 space-y-2">
                    {plan.weakest.map((topic) => (
                      <li key={topic.id}>
                        <Link
                          className="flex min-h-11 items-center justify-between gap-2 rounded-control border border-line px-3 text-sm font-semibold hover:border-ink"
                          href={`/c/${course.slug}/u/${topic.unit}/t/${topic.id}/practice`}
                        >
                          {topic.title}
                          <span className="text-muted">
                            {Math.round((topic.mastery ?? 0) * 100)}% mastery
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted">
                    Every topic is mastered. Continue with a mock exam and the
                    review queue.
                  </p>
                )}
              </div>
            ) : plan.status === 'complete' ? (
              <p className="mt-5 leading-6 text-muted">
                Every topic is mastered. Use the remaining time for mock exams
                and review.
              </p>
            ) : (
              <>
                <p className="mt-4 text-sm leading-6 text-muted">
                  {plan.status === 'behind'
                    ? 'To cover everything before review time, plan on more than one topic some days.'
                    : 'You can cover the remaining topics at about one a day or less.'}
                </p>
                <h3 className="mb-2 mt-5 font-display text-lg font-bold">
                  Suggested for this week
                </h3>
                {plan.suggested.length ? (
                  <ul className="space-y-2">
                    {plan.suggested.map((topic) => (
                      <li key={topic.id}>
                        <Link
                          href={`/c/${course.slug}/u/${topic.unit}/t/${topic.id}`}
                          className="flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-sm hover:border-ink"
                        >
                          <span className="font-semibold">{topic.title}</span>
                          <span className="text-muted">
                            Unit {topic.unit} · day {topic.suggestedDay + 1}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No topics scheduled this week">
                    Your remaining topics are already spaced later in the study
                    window.
                  </EmptyState>
                )}
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
