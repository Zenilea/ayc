import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCourse, getUnit } from '@ayc/content';
import { EmptyState } from '@/components/EmptyState';
import { Math } from '@/components/Math';
import { TopicHeader } from '@/components/TopicHeader';
import { TutorDock } from '@/components/TutorDock';
import { VideoTabs } from '@/components/VideoTabs';
import { getVideoMetadata } from '@/lib/video-metadata';
import { getTopicWithOverlay } from '@/lib/content-overlay';

export const dynamic = 'force-dynamic';

export default async function TopicPage({ params }: { params: Promise<{ course: string; unit: string; topic: string }> }) {
  const { course: slug, unit: rawUnit, topic: id } = await params;
  const course = await getCourse(slug);
  const unit = course && await getUnit(course, Number(rawUnit));
  const topic = course && await getTopicWithOverlay(slug, id);
  if (!course || !unit || !topic || Number(id.split('.')[0]) !== unit.number) notFound();
  const videos = await Promise.all(topic.videos.map(async (video) => ({ ...video, ...await getVideoMetadata(video.youtubeId) })));
  return <div className={`course-${course.slug} mx-auto max-w-4xl`}>
    <TopicHeader course={slug} courseTitle={course.title} unit={unit.number} topic={topic.id} />
    <header className="mb-8">
      <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">Topic {topic.id}</p>
      <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-5xl">{topic.title}</h1>
    </header>
    <div className="space-y-6">
      <section className="rounded-card border border-line bg-paper p-5 shadow-card sm:p-7" aria-labelledby="objectives-heading">
        <h2 id="objectives-heading" className="mb-4 font-display text-xl font-extrabold">What you’ll learn</h2>
        <ul className="space-y-3">{topic.objectives.map((objective) => <li key={objective} className="flex gap-3 leading-7"><span className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--course-tint)] text-sm font-bold text-ink" aria-hidden="true">✓</span><span>{objective}</span></li>)}</ul>
      </section>
      <section aria-labelledby="lesson-video-heading"><h2 id="lesson-video-heading" className="mb-3 font-display text-xl font-extrabold">Watch and learn</h2>{videos.length > 0 ? <VideoTabs videos={videos} course={slug} topicId={topic.id} /> : <EmptyState title="No video picked yet">That’s okay. Start with the key ideas below and check back for a lesson video.</EmptyState>}</section>
      <section aria-labelledby="key-ideas-heading"><h2 id="key-ideas-heading" className="mb-3 font-display text-2xl font-extrabold">Key ideas</h2><div className="space-y-3">{topic.keyIdeas.map((idea, index) => <article key={`${idea}-${index}`} className="rounded-panel border border-line bg-paper p-5 shadow-sm"><span className="mb-2 inline-block text-xs font-bold uppercase tracking-wider text-muted">Idea {index + 1}</span><p className="leading-7"><Math>{idea}</Math></p></article>)}</div></section>
      <div className="flex flex-col gap-3 rounded-card bg-[var(--course-tint)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><p className="font-display text-xl font-extrabold">Ready to try a few?</p><p className="mt-1 text-sm text-muted">Practice makes new ideas feel familiar.</p></div><Link href={`/c/${slug}/u/${unit.number}/t/${topic.id}/practice`} className="inline-flex min-h-12 items-center justify-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700">Practice this topic<span className="ml-2" aria-hidden="true">→</span></Link></div>
    </div>
    <TutorDock />
  </div>;
}
