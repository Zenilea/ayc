import Link from 'next/link';
import type { Course } from '@ayc/content';

export function AppShell({ courses, children }: { courses: Course[]; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only z-50 rounded-control bg-paper p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-cream/95 backdrop-blur">
        <div className="mx-auto flex min-h-[72px] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="font-display flex min-h-11 items-center gap-2 rounded-control text-2xl font-extrabold tracking-tight" aria-label="AYC home">
            <span className="flex size-9 items-center justify-center rounded-xl bg-ink text-sm text-white">A</span><span>AYC</span>
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-3">
            <details className="group relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control px-3 text-sm font-semibold hover:bg-soft focus-visible:outline-offset-2">Courses <span aria-hidden="true">⌄</span></summary>
              <div className="absolute right-0 top-full mt-2 w-64 rounded-panel border border-line bg-paper p-2 shadow-card">
                {courses.map((course) => <Link key={course.slug} className="flex min-h-11 items-center rounded-control px-3 text-sm hover:bg-soft" href={`/c/${course.slug}`}>{course.title}</Link>)}
              </div>
            </details>
            <Link aria-label="Review queue" className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold hover:bg-soft" href="/review">Review</Link>
            <Link aria-label="My learning" className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold hover:bg-soft" href="/me">My learning</Link>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto min-h-[70vh] w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
      <footer className="border-t border-line px-4 py-7 text-center text-xs leading-5 text-muted">
        AP® is a trademark registered by the College Board, which is not affiliated with, and does not endorse, this site.
      </footer>
    </div>
  );
}
