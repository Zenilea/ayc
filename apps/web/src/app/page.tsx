import { loadCourses } from '@ayc/content';
import { CourseCard } from '@/components/CourseCard';
import { Card } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const courses = await loadCourses();
  return <div className="space-y-12 sm:space-y-16">
    <section className="relative overflow-hidden rounded-card border border-line bg-paper px-6 py-10 shadow-card sm:px-10 sm:py-14" aria-labelledby="home-title">
      <div className="relative z-10 max-w-2xl">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-course-physics-tint px-3 py-1.5 text-sm font-bold text-ink"><span className="size-2 rounded-full bg-course-physics" aria-hidden="true" />A friendly place to learn</p>
        <h1 id="home-title" className="font-display text-4xl font-extrabold tracking-tight sm:text-6xl">Ace Your Classes</h1>
        <p className="mt-4 max-w-xl text-lg leading-8 text-muted">Build confidence one clear idea and one small win at a time.</p>
        <a href="#courses" className="mt-7 inline-flex min-h-12 items-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700">Pick a course<span className="ml-3" aria-hidden="true">↓</span></a>
      </div>
      <div className="pointer-events-none absolute -right-12 -top-10 hidden size-72 rounded-full border-[28px] border-course-psychology-tint sm:block" aria-hidden="true"><div className="absolute inset-8 rounded-full border-[18px] border-course-biology-tint" /></div>
    </section>
    <section id="courses" aria-labelledby="courses-title">
      <div className="mb-5"><p className="text-sm font-bold uppercase tracking-wider text-muted">Choose your next step</p><h2 id="courses-title" className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">Pick a course</h2></div>
      <div className="grid gap-4 sm:grid-cols-2">{courses.map((course) => <CourseCard key={course.slug} course={course} />)}</div>
    </section>
    <section aria-labelledby="continue-title">
      <Card className="flex flex-col gap-4 border-0 bg-soft p-6 shadow-none sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div><p className="text-sm font-bold text-muted">Your learning space</p><h2 id="continue-title" className="mt-1 font-display text-xl font-extrabold">Start anywhere; AYC will remember where you left off</h2><p className="mt-2 text-sm text-muted">For now, choose the topic that feels right today.</p></div>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-paper text-xl" aria-hidden="true">✦</span>
      </Card>
    </section>
  </div>;
}
