import { notFound } from 'next/navigation';
import { getCourse, getTopics } from '@ayc/content';
import { ensureUser, progressFor, startedTopicIds } from '@ayc/db';
import { FlashcardStudy } from '@/components/FlashcardStudy';
import { EmptyState } from '@/components/EmptyState';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { selectFlashcardQueue } from '@/lib/flashcards';

export const dynamic = 'force-dynamic';

export default async function CourseFlashcardsPage({
  params,
}: {
  params: Promise<{ course: string }>;
}) {
  const { course: slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  const topics = (
    await Promise.all(
      course.units.map((unit) => getTopics(course, unit.number)),
    )
  ).flat();
  const all = topics.flatMap((topic) =>
    (topic.flashcards ?? []).map((card) => ({ ...card, topicId: topic.id })),
  );
  const user = await ensureUser(await identity());
  const now = new Date();
  const progress = await progressFor(
    user.id,
    course.slug,
    all.map((card) => card.id),
  );
  const startedIds = new Set(await startedTopicIds(user.id, course.slug));
  const queue = selectFlashcardQueue(all, progress, startedIds, now);
  return (
    <div className={`course-${course.slug} mx-auto max-w-3xl`}>
      <Breadcrumbs
        items={[
          { label: 'Courses', href: '/' },
          { label: course.title, href: `/c/${slug}` },
          { label: 'Flashcards' },
        ]}
      />
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Flashcards to review
        </h1>
        <p className="mt-3 leading-7 text-muted">
          {queue.newCount} new today · {queue.dueCount} due
        </p>
      </header>
      {queue.cards.length ? (
        <FlashcardStudy
          course={course.slug}
          cards={queue.cards}
          backHref={`/c/${slug}`}
          backLabel={`Back to ${course.title}`}
        />
      ) : (
        <EmptyState
          title={
            all.length > progress.length
              ? "You've studied today's new cards."
              : 'Nothing due. Come back tomorrow.'
          }
        />
      )}
    </div>
  );
}
