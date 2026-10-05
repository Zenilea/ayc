import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse, getTopics } from '@ayc/content';
import { dueCards, ensureUser, progressFor } from '@ayc/db';
import { FlashcardStudy } from '@/components/FlashcardStudy';
import { EmptyState } from '@/components/EmptyState';
import { identity } from '@/lib/auth';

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
  const saved = new Map(progress.map((row) => [row.cardId, row]));
  const dueRows = await dueCards(user.id, course.slug, now);
  const byId = new Map(all.map((card) => [card.id, card]));
  const dueSaved = dueRows.flatMap((row) =>
    byId.has(row.cardId) ? [byId.get(row.cardId)!] : [],
  );
  const unseen = all.filter((card) => !saved.has(card.id));
  const cards = [...dueSaved, ...unseen].slice(0, 30);
  return (
    <div className={`course-${course.slug} mx-auto max-w-3xl`}>
      <nav aria-label="Breadcrumb" className="mb-6">
        <Link
          href={`/c/${slug}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline underline-offset-2 hover:text-ink"
        >
          {course.title}
        </Link>
      </nav>
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Review due flashcards
        </h1>
        <p className="mt-3 leading-7 text-muted">
          A short set of terms and ideas to bring back to mind.
        </p>
      </header>
      {cards.length ? (
        <FlashcardStudy
          course={course.slug}
          cards={cards}
          backHref={`/c/${slug}`}
        />
      ) : (
        <EmptyState title="Nothing due. Come back tomorrow." />
      )}
    </div>
  );
}
