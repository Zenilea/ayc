import { notFound } from 'next/navigation';
import { getCourse, getTopic, getUnit } from '@ayc/content';
import { FlashcardStudy } from '@/components/FlashcardStudy';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export default async function TopicFlashcardsPage({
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
  const cards = topic.flashcards ?? [];
  if (cards.length === 0) notFound();
  return (
    <div className={`course-${course.slug} mx-auto max-w-3xl`}>
      <Breadcrumbs
        items={[
          { label: 'Courses', href: '/' },
          { label: course.title, href: `/c/${slug}` },
          {
            label: `Unit ${unit.number}: ${unit.title}`,
            href: `/c/${slug}/u/${unit.number}`,
          },
          {
            label: `${topic.id} ${topic.title}`,
            href: `/c/${slug}/u/${unit.number}/t/${topic.id}`,
          },
          { label: 'Flashcards' },
        ]}
      />
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {topic.title} flashcards
        </h1>
        <p className="mt-3 leading-7 text-muted">
          Recall the idea first, then check the answer.
        </p>
      </header>
      <FlashcardStudy
        course={course.slug}
        cards={cards}
        backHref={`/c/${slug}/u/${unit.number}/t/${topic.id}`}
        backLabel="Back to topic"
      />
    </div>
  );
}
