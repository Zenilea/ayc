import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse, getQuestions, getTopic, getUnit } from '@ayc/content';
import { ensureUser, getFrqGrade, latestAttempts } from '@ayc/db';
import { identity } from '@/lib/auth';
import { PracticeShell } from '@/components/PracticeShell';

export const dynamic = 'force-dynamic';

export default async function PracticePage({
  params,
}: {
  params: Promise<{ course: string; unit: string; topic: string }>;
}) {
  const { course: slug, unit: rawUnit, topic: id } = await params;
  const course = await getCourse(slug);
  const unit = course && (await getUnit(course, Number(rawUnit)));
  const topic = course && (await getTopic(course, id));
  if (!course || !unit || !topic || Number(id.split('.')[0]) !== unit.number)
    notFound();
  const questions = await getQuestions(course, topic.id);
  // Read the student's own history so a reload shows what they already answered
  // instead of resetting the set to blank.
  const user = await ensureUser(await identity());
  const attempts = await latestAttempts(user.id, course.slug, topic.id);
  const resumed = await Promise.all(
    attempts.map(async (attempt) => ({
      ...attempt,
      grade:
        attempt.correct === null
          ? await getFrqGrade(user.id, attempt.attemptId)
          : null,
      answerTruncated: attempt.answer.length > 8000,
    })),
  );
  return (
    <div className={`course-${course.slug} mx-auto max-w-5xl`}>
      <nav aria-label="Breadcrumb" className="mb-6">
        <ol className="flex min-h-11 flex-wrap items-center gap-2 text-sm font-semibold text-muted">
          <li>
            <Link
              href={`/c/${slug}`}
              className="inline-flex min-h-11 items-center rounded px-1 hover:text-ink"
            >
              {course.title}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link
              href={`/c/${slug}/u/${unit.number}`}
              className="inline-flex min-h-11 items-center rounded px-1 hover:text-ink"
            >
              Unit {unit.number}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link
              href={`/c/${slug}/u/${unit.number}/t/${topic.id}`}
              className="inline-flex min-h-11 items-center rounded px-1 hover:text-ink"
            >
              {topic.id}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="px-1 py-2 text-ink">
            Practice
          </li>
        </ol>
      </nav>
      <header className="mb-8">
        <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">
          Topic {topic.id}
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Practice · {topic.title}
        </h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          Take your time. This is a place to try, think, and keep learning.
        </p>
      </header>
      <PracticeShell
        topic={topic}
        course={course.slug}
        questions={questions}
        resumed={resumed}
      />
    </div>
  );
}
