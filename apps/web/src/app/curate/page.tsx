import Link from 'next/link';
import {
  getCourseTopics,
  getQuestions,
  loadCourses,
  unitOf,
} from '@ayc/content';
import { listQueue, openQuestionFlags } from '@ayc/db';
import { getVideoMetadata } from '@/lib/video-metadata';
import { EmptyState } from '@/components/EmptyState';
import { QueueControls, type QueueCard } from './QueueControls';
import { ManualVideoForm } from './ManualVideoForm';
import { FlagReview, type FlagRow } from './FlagReview';
import { frqDisplayLabel } from '@/lib/frq-label';
import { addManualVideo, decideCandidate } from './actions';

export const dynamic = 'force-dynamic';

export default async function CuratePage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>;
}) {
  const [{ course: filter }, courses, queue, questionFlags] = await Promise.all(
    [searchParams, loadCourses(), listQueue(), openQuestionFlags()],
  );
  const courseRows = await Promise.all(
    courses.map(async (course) => ({
      course,
      topics: await getCourseTopics(course),
    })),
  );
  const pending = queue
    .filter(
      (item) =>
        item.status === 'pending' && (!filter || item.course === filter),
    )
    .sort(
      (a, b) =>
        a.course.localeCompare(b.course) ||
        a.topicId.localeCompare(b.topicId, undefined, { numeric: true }),
    );
  const cards: QueueCard[] = await Promise.all(
    pending.map(async (item) => {
      const course = courses.find((entry) => entry.slug === item.course)!;
      const unit = course.units.find(
        (entry) => entry.number === unitOf(item.topicId),
      );
      const topic = courseRows
        .find((entry) => entry.course.slug === item.course)
        ?.topics.find((entry) => entry.id === item.topicId);
      const metadata = await getVideoMetadata(item.payload.youtubeId);
      return {
        id: item.id,
        title: metadata.title,
        channel: metadata.channel,
        youtubeId: item.payload.youtubeId,
        startSeconds: item.payload.startSeconds ?? 0,
        course: item.course,
        topicId: item.topicId,
        unitNumber: unitOf(item.topicId),
        unitTitle: unit?.title ?? `Unit ${unitOf(item.topicId)}`,
        topicTitle: topic?.title ?? item.topicId,
      };
    }),
  );
  const counters = courses.map((course) => ({
    slug: course.slug,
    title: course.title,
    pending: queue.filter(
      (item) => item.course === course.slug && item.status === 'pending',
    ).length,
    approved: queue.filter(
      (item) => item.course === course.slug && item.status === 'approved',
    ).length,
  }));
  // The question is read from the bank rather than stored with the report, so a
  // report never becomes a second copy of the content that could drift from it.
  const flags: FlagRow[] = await Promise.all(
    questionFlags
      .filter((flag) => !filter || flag.course === filter)
      .map(async (flag) => {
        const course = courses.find((entry) => entry.slug === flag.course);
        const questions = course
          ? await getQuestions(course, flag.topicId)
          : [];
        const question = questions.find((item) => item.id === flag.questionId);
        return {
          id: flag.id,
          course: flag.course,
          topicId: flag.topicId,
          reason: flag.reason,
          createdAt:
            flag.createdAt instanceof Date
              ? flag.createdAt.toISOString()
              : String(flag.createdAt),
          stem: question?.stem ?? null,
          kind: question?.kind ?? null,
          keyed: question?.kind === 'mcq' ? question.answer : null,
          options:
            question?.kind === 'mcq'
              ? question.options.map((option) => ({
                  key: option.key,
                  text: option.text,
                }))
              : null,
          frqLabel:
            question?.kind === 'frq'
              ? frqDisplayLabel(
                  question.frqType,
                  question.rubric.reduce(
                    (sum, criterion) => sum + criterion.points,
                    0,
                  ),
                )
              : null,
        };
      }),
  );

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Curate videos</h1>
        <p className="mt-2 text-muted">
          Review candidates before they appear in lessons.
        </p>
      </header>
      <section
        aria-label="Queue counts"
        className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {counters.map((item) => (
          <div
            key={item.slug}
            className="rounded-panel border border-line bg-paper p-4"
          >
            <h2 className="font-bold">{item.title}</h2>
            <p className="text-sm text-muted">
              {item.pending} pending · {item.approved} approved
            </p>
          </div>
        ))}
      </section>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Filter:</span>
        <Link
          href="/curate"
          className={`rounded-full px-4 py-2 text-sm ${!filter ? 'bg-primary text-primary-foreground' : 'bg-soft'}`}
        >
          All courses
        </Link>
        {courses.map((course) => (
          <Link
            key={course.slug}
            href={`/curate?course=${course.slug}`}
            className={[
              'rounded-full px-4 py-2 text-sm',
              filter === course.slug
                ? 'bg-primary text-primary-foreground'
                : 'bg-soft',
            ].join(' ')}
          >
            {course.title}
          </Link>
        ))}
      </div>
      <section aria-labelledby="pending-heading">
        <h2
          id="pending-heading"
          className="mb-4 font-display text-2xl font-extrabold"
        >
          Pending candidates ({cards.length})
        </h2>
        {cards.length ? (
          <QueueControls candidates={cards} decideCandidate={decideCandidate} />
        ) : (
          <EmptyState title="Nothing waiting for review">
            New video suggestions will show up here. You can also add a video
            directly below.
          </EmptyState>
        )}
      </section>
      <section className="mt-8 rounded-card border border-line bg-paper p-6">
        <h2 className="font-display text-2xl font-extrabold">Add a video</h2>
        <p className="mt-1 text-sm text-muted">
          Manual additions are approved immediately.
        </p>
        <ManualVideoForm
          addManualVideo={addManualVideo}
          courses={courseRows.map(({ course, topics }) => ({
            slug: course.slug,
            title: course.title,
            topics: topics.map((topic) => ({
              id: topic.id,
              title: topic.title,
              unit: unitOf(topic.id),
            })),
          }))}
        />
      </section>
      <section className="mt-8" aria-labelledby="reported-heading">
        <h2
          id="reported-heading"
          className="mb-1 font-display text-2xl font-extrabold"
        >
          Reported questions ({flags.length})
        </h2>
        <p className="mb-4 text-sm text-muted">
          Sent in from a practice page. Fix the question in a commit, then mark
          it handled.
        </p>
        {flags.length ? (
          <FlagReview flags={flags} />
        ) : (
          <EmptyState title="No reports waiting">
            Nothing has been flagged from a practice page.
          </EmptyState>
        )}
      </section>
    </div>
  );
}
