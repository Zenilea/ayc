import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse, getTopics } from '@ayc/content';
import {
  ensureUser,
  listMockExams,
  activeMockExam,
  progressFor,
} from '@ayc/db';
import { identity } from '@/lib/auth';
import { UnitPath } from '@/components/UnitPath';
import { startedTopicCount, unitProgressFor } from '@/lib/progress';
import { mockExamExpired } from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { PracticeTestLauncher } from '@/components/MockExam';

export const dynamic = 'force-dynamic';

export default async function CoursePage({
  params,
}: {
  params: Promise<{ course: string }>;
}) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  // Counted over topics that exist in the course, so the figure cannot pass 100%.
  const { started, total: topicTotal } = await startedTopicCount(course);
  const explored =
    topicTotal === 0 ? 0 : Math.round((started / topicTotal) * 100);
  const user = await ensureUser(await identity());
  let activeExam = await activeMockExam(user.id, slug);
  if (activeExam && mockExamExpired(activeExam.deadlineAt)) {
    await finishMockExam(user.id, activeExam);
    activeExam = await activeMockExam(user.id, slug);
  }
  const [history, mockHistory] = await Promise.all([
    listMockExams(user.id, slug, undefined, 'challenge'),
    listMockExams(user.id, slug, undefined, 'mock'),
  ]);
  const lastChallenge = history.find((exam) => exam.submittedAt);
  const topics = (
    await Promise.all(
      course.units.map((unit) => getTopics(course, unit.number)),
    )
  ).flat();
  const allCards = topics.flatMap((topic) =>
    (topic.flashcards ?? []).map((card) => ({ ...card, topicId: topic.id })),
  );
  const progress = allCards.length
    ? await progressFor(
        user.id,
        course.slug,
        allCards.map((card) => card.id),
      )
    : [];
  const saved = new Map(progress.map((item) => [item.cardId, item]));
  const now = new Date();
  const dueCount = allCards.filter(
    (card) => !saved.has(card.id) || saved.get(card.id)!.dueAt <= now,
  ).length;
  return (
    <div className={`course-${course.slug}`}>
      <section className="mb-8 overflow-hidden rounded-card border border-line bg-paper shadow-card">
        <div className="h-2.5 bg-[var(--course-accent)]" />
        <div className="px-5 py-7 sm:px-8 sm:py-9">
          <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">
            Your course path
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {course.title}
          </h1>
          <p className="mt-3 max-w-2xl leading-7 text-muted">
            Take it one unit at a time. Every step is a chance to understand
            something new.
          </p>
        </div>
      </section>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold">
            Your unit path
          </h2>
          <p className="mt-1 text-sm text-muted">
            {course.units.length} units ·{' '}
            {started === 0
              ? 'Start anywhere'
              : `${started} of ${topicTotal} topics started`}
          </p>
        </div>
        <span className="rounded-full bg-[var(--course-tint)] px-3 py-2 text-xs font-bold text-ink">
          {explored}% explored
        </span>
      </div>
      <UnitPath course={course} progress={await unitProgressFor(course)} />
      <section className="mt-8 rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold">Mock exams</h2>
            <p className="mt-1 text-sm text-muted">
              Timed multiple-choice practice with a score report.
            </p>
          </div>
          <Link
            href={`/c/${slug}/mock-exam`}
            className="inline-flex min-h-12 items-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700"
          >
            {activeExam ? 'Resume exam' : 'Start a mock exam'}
          </Link>
        </div>
        {mockHistory.length > 0 && (
          <ul className="mt-5 divide-y divide-line">
            {mockHistory.map((exam) => (
              <li
                key={exam.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <span>
                  {new Date(exam.startedAt).toLocaleDateString()} ·{' '}
                  {exam.length} ·{' '}
                  {exam.submittedAt
                    ? `${exam.correct}/${exam.total} (${Math.round(((exam.correct ?? 0) * 100) / exam.total)}%, estimate ${estimate(exam.correct ?? 0, exam.total)})`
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
          className="mt-8 rounded-card border border-line bg-paper p-5 shadow-card"
          aria-labelledby="flashcards-heading"
        >
          <h2
            id="flashcards-heading"
            className="font-display text-2xl font-extrabold"
          >
            Flashcards
          </h2>
          <p className="mt-2 text-sm text-muted">
            {dueCount} {dueCount === 1 ? 'card' : 'cards'} due
          </p>
          <Link
            href={`/c/${course.slug}/flashcards`}
            className="mt-3 inline-flex min-h-11 items-center rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
          >
            Review due cards
          </Link>
        </section>
      )}
      <section className="mt-8 rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7">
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

function estimate(correct: number, total: number) {
  const fraction = total ? correct / total : 0;
  return fraction >= 0.75
    ? 5
    : fraction >= 0.6
      ? 4
      : fraction >= 0.45
        ? 3
        : fraction >= 0.3
          ? 2
          : 1;
}
