import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCourse, getQuestionCounts, getTopic, getUnit } from '@ayc/content';
import { ensureUser, topicSummaries } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { Math } from '@/components/Math';
import { LessonText } from '@/components/LessonText';
import { PracticeCta } from '@/components/PracticeCta';
import { TopicHeader } from '@/components/TopicHeader';
import { TutorDock } from '@/components/TutorDock';
import { VideoTabs } from '@/components/VideoTabs';
import { getVideoMetadata } from '@/lib/video-metadata';
import { getTopicWithOverlay } from '@/lib/content-overlay';
import { identity } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function TopicPage({
  params,
  searchParams,
}: {
  params: Promise<{ course: string; unit: string; topic: string }>;
  searchParams: Promise<{ questionId?: string; questionExcerpt?: string }>;
}) {
  const [{ course: slug, unit: rawUnit, topic: id }, query] = await Promise.all(
    [params, searchParams],
  );
  const course = await getCourse(slug);
  const unit = course && (await getUnit(course, Number(rawUnit)));
  const topic = course && (await getTopicWithOverlay(slug, id));
  if (!course || !unit || !topic || Number(id.split('.')[0]) !== unit.number)
    notFound();
  const videos = await Promise.all(
    topic.videos.map(async (video) => ({
      ...video,
      ...(await getVideoMetadata(video.youtubeId)),
    })),
  );
  // Counts only, so the page can report progress without shipping question bodies.
  const counts = await getQuestionCounts(course);
  const questionCount = counts[topic.id] ?? 0;
  const flashcardCount =
    (await getTopic(course, topic.id))?.flashcards?.length ?? 0;
  const user = await ensureUser(await identity());
  const summary = (await topicSummaries(user.id, slug)).find(
    (item) => item.topicId === topic.id,
  );
  return (
    <div className={`course-${course.slug} mx-auto max-w-4xl`}>
      <TopicHeader
        course={slug}
        courseTitle={course.title}
        unit={unit.number}
        unitTitle={unit.title}
        topic={topic.id}
        topicTitle={topic.title}
      />
      <header className="mb-8">
        <p className="mb-2 text-sm font-semibold text-muted">
          Topic {topic.id}
        </p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {topic.title}
        </h1>
      </header>
      <div className="space-y-6">
        <section
          className="rounded-card border border-line bg-paper p-6 shadow-card sm:p-6"
          aria-labelledby="objectives-heading"
        >
          <h2
            id="objectives-heading"
            className="mb-4 font-display text-xl font-extrabold"
          >
            What you’ll learn
          </h2>
          <ul className="space-y-3">
            {topic.objectives.map((objective) => (
              <li key={objective} className="flex gap-3 leading-7">
                <span
                  className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--course-tint)] text-sm font-bold text-ink"
                  aria-hidden="true"
                >
                  ✓
                </span>
                <span>{objective}</span>
              </li>
            ))}
          </ul>
        </section>
        {topic.lesson && (
          <section
            className="rounded-card border border-line bg-paper p-6 shadow-card sm:p-6"
            aria-labelledby="lesson-heading"
          >
            <h2
              id="lesson-heading"
              className="mb-4 font-display text-2xl font-extrabold"
            >
              Lesson
            </h2>
            <LessonText text={topic.lesson.explanation} />
            <div className="mt-6 border-t border-line pt-5">
              <h3 className="mb-3 font-display text-xl font-bold">
                Worked example
              </h3>
              <LessonText text={topic.lesson.example.prompt} />
              <details className="mt-3 rounded-control border border-line p-4">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                  Show solution
                </summary>
                <div className="mt-2">
                  <LessonText text={topic.lesson.example.solution} />
                </div>
              </details>
            </div>
          </section>
        )}
        <PracticeCta
          course={slug}
          unit={unit.number}
          topicId={topic.id}
          total={questionCount}
          summary={summary}
          flashcardHref={`/c/${slug}/u/${unit.number}/t/${topic.id}/flashcards`}
          flashcardCount={flashcardCount}
        />
        <section aria-labelledby="key-ideas-heading">
          <details className="rounded-panel border border-line bg-paper p-5">
            <summary
              id="key-ideas-heading"
              className="min-h-11 cursor-pointer py-2 font-display text-xl font-extrabold"
            >
              Key ideas
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-6 leading-7">
              {topic.keyIdeas.map((idea, index) => (
                <li key={`${idea}-${index}`}>
                  <Math>{idea}</Math>
                </li>
              ))}
            </ul>
          </details>
        </section>
        <section aria-labelledby="lesson-video-heading">
          <h2
            id="lesson-video-heading"
            className="mb-3 font-display text-xl font-extrabold"
          >
            Watch and learn
          </h2>
          {videos.length > 0 ? (
            <VideoTabs videos={videos} course={slug} topicId={topic.id} />
          ) : (
            <EmptyState title="No video picked yet" compact />
          )}
        </section>
        {topic.practice.official.length > 0 && (
          <section aria-labelledby="official-practice-heading">
            <h2
              id="official-practice-heading"
              className="mb-3 font-display text-xl font-extrabold"
            >
              Official practice
            </h2>
            <ul className="space-y-2">
              {topic.practice.official.map((item) => (
                <li key={item.url}>
                  <Link
                    href={item.url}
                    className="font-semibold underline underline-offset-2"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <TutorDock
        course={slug}
        topicId={topic.id}
        topicTitle={topic.title}
        questionId={query.questionId}
        questionExcerpt={query.questionExcerpt?.slice(0, 180)}
      />
    </div>
  );
}
