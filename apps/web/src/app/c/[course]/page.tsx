import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse, getCourseTopics } from '@ayc/content';
import {
  ensureUser,
  listMockExams,
  activeMockExam,
  progressFor,
} from '@ayc/db';
import { identity } from '@/lib/auth';
import { UnitPath } from '@/components/UnitPath';
import {
  courseMasteryPercent,
  courseTopicProgress,
  masteryExplanation,
  startedTopicCount,
  unitProgressFromTopics,
} from '@/lib/progress';
import { estimateApScore, mockExamExpired } from '@/lib/mock-exam';
import { PracticeTestLauncher } from '@/components/MockExamLauncher';
import { Button } from '@/components/ui/button';
import { selectFlashcardQueue } from '@/lib/flashcards';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export default async function CoursePage({
  params,
}: {
  params: Promise<{ course: string }>;
}) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  const [user, topics] = await Promise.all([
    ensureUser(await identity()),
    getCourseTopics(course),
  ]);
  const [topicProgress, foundActiveExam, history, mockHistory] =
    await Promise.all([
      courseTopicProgress(course, user.id, topics),
      activeMockExam(user.id, slug),
      listMockExams(user.id, slug, undefined, 'challenge'),
      listMockExams(user.id, slug, undefined, 'mock'),
    ]);
  const started = startedTopicCount(topicProgress);
  const mastery = courseMasteryPercent(topicProgress);
  const activeExam =
    foundActiveExam && !mockExamExpired(foundActiveExam.deadlineAt)
      ? foundActiveExam
      : undefined;
  const lastChallenge = history.find((exam) => exam.submittedAt);
  const allCards = topics.flatMap((topic) =>
    (topic.flashcards ?? []).map((card) => ({ ...card, topicId: topic.id })),
  );
  const savedCards = allCards.length
    ? await progressFor(
        user.id,
        course.slug,
        allCards.map((card) => card.id),
      )
    : [];
  const startedIds = new Set(
    topicProgress.filter((item) => item.started).map((item) => item.topicId),
  );
  const queue = selectFlashcardQueue(allCards, savedCards, startedIds);
  const unitProgress = unitProgressFromTopics(course, topicProgress);
  return (
    <div className={`course-${course.slug}`}>
      <Breadcrumbs
        items={[{ label: 'Courses', href: '/' }, { label: course.title }]}
      />
      <section className="mb-8 overflow-hidden rounded-card border border-line bg-paper shadow-card">
        <div className="h-2.5 bg-[var(--course-accent)]" />
        <div className="px-5 py-6 sm:px-8 sm:py-8">
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {course.title}
          </h1>
          <p className="mt-3 max-w-2xl leading-7 text-muted">
            Build understanding with short lessons, practice questions, and
            review cards for each unit.
          </p>
        </div>
      </section>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold">
            Your unit path
          </h2>
          <p className="mt-1 text-sm text-muted">
            {course.units.length} units · {mastery}% mastery ·{' '}
            {started === 0
              ? 'Start anywhere'
              : `${started} of ${topicProgress.length} topics started`}
          </p>
          <p className="mt-1 text-xs text-muted">{masteryExplanation}</p>
        </div>
      </div>
      <UnitPath course={course} progress={unitProgress} />
      <section className="mt-8 rounded-panel border border-line bg-paper p-6 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold">Mock exams</h2>
            <p className="mt-1 text-sm text-muted">
              Timed multiple-choice practice with a score report.
            </p>
          </div>
          <Button href={`/c/${slug}/mock-exam`}>
            {activeExam ? 'Resume exam' : 'Start a mock exam'}
          </Button>
        </div>
        {mockHistory.length > 0 && (
          <ul className="mt-6 divide-y divide-line">
            {mockHistory.map((exam) => (
              <li
                key={exam.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span>
                  {new Date(exam.startedAt).toLocaleDateString()} ·{' '}
                  {exam.length} ·{' '}
                  {exam.submittedAt
                    ? `${exam.correct}/${exam.total} (${Math.round(
                        ((exam.correct ?? 0) * 100) / exam.total,
                      )}%, estimate ${estimateApScore(
                        course,
                        (exam.correct ?? 0) / exam.total,
                      )})`
                    : 'In progress'}
                </span>
                <Link
                  href={
                    exam.submittedAt
                      ? `/c/${slug}/mock-exam/${exam.id}`
                      : `/c/${slug}/mock-exam`
                  }
                  className="font-semibold underline"
                >
                  {exam.submittedAt ? 'View report' : 'Resume'}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {allCards.length > 0 && (
        <section
          className="mt-8 rounded-card border border-line bg-paper p-6 shadow-card"
          aria-labelledby="flashcards-heading"
        >
          <h2
            id="flashcards-heading"
            className="font-display text-2xl font-extrabold"
          >
            Flashcards
          </h2>
          <p className="mt-2 text-sm text-muted">
            {queue.newCount} new today · {queue.dueCount} due
          </p>
          <Link
            href={`/c/${course.slug}/flashcards`}
            className={[
              'mt-3 inline-flex min-h-11 items-center rounded-control border',
              'border-line px-4 text-sm font-semibold hover:border-ink',
            ].join(' ')}
          >
            Study flashcards
          </Link>
        </section>
      )}
      <section className="mt-8 rounded-panel border border-line bg-paper p-6 shadow-card sm:p-6">
        <h2 className="font-display text-2xl font-extrabold">
          Course challenge
        </h2>
        <PracticeTestLauncher
          course={slug}
          kind="challenge"
          title="course challenge"
          count={30}
        />
        {lastChallenge && (
          <p className="mt-4 text-sm text-muted">
            <Link
              href={`/c/${slug}/mock-exam/${lastChallenge.id}`}
              className="font-semibold underline"
            >
              Last course challenge: {lastChallenge.correct} of{' '}
              {lastChallenge.total}
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
