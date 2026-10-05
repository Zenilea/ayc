import { notFound } from 'next/navigation';
import { getCourse, getQuestionCounts } from '@ayc/content';
import { courseProgress, ensureUser } from '@ayc/db';
import { UnitPath } from '@/components/UnitPath';
import { unitProgressFor } from '@/lib/progress';
import { identity } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function CoursePage({ params }: { params: Promise<{ course: string }> }) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  // Counted from recorded answers, not from pages visited, because answering is
  // the only evidence that a topic was actually practised.
  const user = await ensureUser(await identity());
  const progress = await courseProgress(user.id, slug);
  // Topics live in their own files, so the bank is also the list of topics.
  const topicTotal = Object.keys(await getQuestionCounts(course)).length;
  const explored = topicTotal === 0 ? 0 : Math.round((progress.started / topicTotal) * 100);
  return <div className={`course-${course.slug}`}>
    <section className="mb-8 overflow-hidden rounded-card border border-line bg-paper shadow-card">
      <div className="h-2.5 bg-[var(--course-accent)]" />
      <div className="px-5 py-7 sm:px-8 sm:py-9">
        <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">Your course path</p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{course.title}</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">Take it one unit at a time. Every step is a chance to understand something new.</p>
      </div>
    </section>
    <div className="mb-5 flex items-end justify-between gap-3"><div><h2 className="font-display text-2xl font-extrabold">Your unit path</h2><p className="mt-1 text-sm text-muted">{course.units.length} units · {progress.started === 0 ? 'Start anywhere' : `${progress.started} of ${topicTotal} topics started`}</p></div><span className="rounded-full bg-[var(--course-tint)] px-3 py-2 text-xs font-bold text-ink">{explored}% explored</span></div>
    <UnitPath course={course} progress={await unitProgressFor(course)} />
  </div>;
}
