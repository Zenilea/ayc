import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse, getTopics, getUnit } from '@ayc/content';
import { EmptyState } from '@/components/EmptyState';
import { TopicList } from '@/components/TopicList';
import { ensureUser, listMockExams } from '@ayc/db';
import { identity } from '@/lib/auth';
import { PracticeTestLauncher } from '@/components/MockExamLauncher';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { courseTopicProgress } from '@/lib/progress';

export const dynamic = 'force-dynamic';

export default async function UnitPage({
  params,
}: {
  params: Promise<{ course: string; unit: string }>;
}) {
  const { course: slug, unit: unitParam } = await params;
  const n = Number(unitParam);
  const course = await getCourse(slug);
  const unit = course && (await getUnit(course, n));
  if (!course || !unit || !Number.isInteger(n)) notFound();
  const topics = await getTopics(course, n);
  const user = await ensureUser(await identity());
  const [progress, exams] = await Promise.all([
    courseTopicProgress(course, user.id, topics),
    listMockExams(user.id, slug),
  ]);
  const lastTest = exams.find(
    (exam) => exam.kind === 'unit' && exam.unit === n && exam.submittedAt,
  );
  return (
    <div className={`course-${course.slug}`}>
      <Breadcrumbs
        items={[
          { label: 'Courses', href: '/' },
          { label: course.title, href: `/c/${slug}` },
          { label: `Unit ${unit.number}: ${unit.title}` },
        ]}
      />
      <section className="mb-8 overflow-hidden rounded-card border border-line bg-paper shadow-card">
        <div className="h-2.5 bg-[var(--course-accent)]" />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {unit.title}
            </h1>
          </div>
          {unit.examWeight && (
            <span className="w-fit rounded-full bg-[var(--course-tint)] px-4 py-2 text-sm font-bold text-ink">
              Exam weight {unit.examWeight.min}-{unit.examWeight.max}%
            </span>
          )}
        </div>
      </section>
      <section aria-labelledby="topics-heading">
        <div className="mb-6">
          <h2
            id="topics-heading"
            className="font-display text-2xl font-extrabold"
          >
            Explore the topics
          </h2>
          <p className="mt-1 text-muted">Choose a topic to get started.</p>
        </div>
        {topics.length > 0 ? (
          <TopicList
            topics={topics}
            course={slug}
            unit={n}
            progress={progress}
          />
        ) : (
          <EmptyState title="Topics for this unit arrive soon">
            This unit is ready when you are. Check back soon for bite-sized
            lessons.
          </EmptyState>
        )}
      </section>
      <section className="mt-8 rounded-panel border border-line bg-paper p-6 shadow-card sm:p-6">
        <h2 className="font-display text-2xl font-extrabold">Unit test</h2>
        <PracticeTestLauncher
          course={slug}
          kind="unit"
          unit={n}
          title="unit test"
          count={15}
        />
        {lastTest && (
          <p className="mt-4 text-sm text-muted">
            <Link
              href={`/c/${slug}/mock-exam/${lastTest.id}`}
              className="font-semibold underline"
            >
              Last unit test: {lastTest.correct} of {lastTest.total}
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
