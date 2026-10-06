import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { Course } from '@ayc/content';
import { HydrationMarker } from './HydrationMarker';

export function AppShell({
  courses,
  children,
}: {
  courses: Course[];
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <HydrationMarker />
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-paper p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-cream/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-nowrap items-center gap-1 px-2 sm:min-h-16 sm:justify-between sm:gap-3 sm:px-6">
          <Link
            href="/"
            className="font-display flex min-h-11 shrink-0 items-center gap-1 rounded-control text-xl font-extrabold tracking-tight sm:gap-2 sm:text-2xl"
            aria-label="AYC home"
          >
            <span className="flex size-8 items-center justify-center rounded-control bg-ink text-sm text-primary-foreground sm:size-9">
              A
            </span>
            <span>AYC</span>
          </Link>
          <nav
            aria-label="Main navigation"
            className="flex shrink-0 items-center gap-0 sm:gap-3"
          >
            <details className="group relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center rounded-control px-2 text-xs font-semibold hover:bg-soft focus-visible:outline-offset-2 sm:gap-2 sm:px-3 sm:text-sm">
                Courses{' '}
                <span aria-hidden="true" className="hidden sm:inline">
                  ⌄
                </span>
              </summary>
              <div className="absolute left-0 top-full mt-2 w-64 rounded-panel border border-line bg-paper p-2 shadow-card sm:left-auto sm:right-0">
                {courses.map((course) => (
                  <Link
                    key={course.slug}
                    className="flex min-h-11 items-center rounded-control px-3 text-sm hover:bg-soft"
                    href={`/c/${course.slug}`}
                  >
                    {course.title}
                  </Link>
                ))}
              </div>
            </details>
            <Link
              aria-label="Review queue"
              className="inline-flex min-h-11 items-center rounded-control px-1.5 text-xs font-semibold hover:bg-soft sm:px-3 sm:text-sm"
              href="/review"
            >
              Review
            </Link>
            <Link
              aria-label="My learning"
              className="inline-flex min-h-11 items-center rounded-control px-1.5 text-xs font-semibold hover:bg-soft sm:px-3 sm:text-sm"
              href="/me"
            >
              <span className="sm:hidden">Me</span>
              <span className="hidden sm:inline">My learning</span>
            </Link>
            <Link
              aria-label="Study plan"
              className="inline-flex min-h-11 items-center rounded-control px-1.5 text-xs font-semibold hover:bg-soft sm:px-3 sm:text-sm"
              href="/plan"
            >
              Plan
            </Link>
          </nav>
          <form
            action="/search"
            role="search"
            className="flex min-h-11 min-w-0 flex-1 gap-1 sm:max-w-64 sm:gap-2"
          >
            <label className="sr-only" htmlFor="site-search">
              Search courses and topics
            </label>
            <input
              id="site-search"
              name="q"
              type="search"
              placeholder="Search"
              className="min-w-0 flex-1 rounded-control border border-line bg-paper px-2 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:px-3 sm:text-sm"
            />
            <Button
              variant="secondary"
              className="min-h-11 rounded-control border border-line bg-paper px-2 text-xs font-semibold hover:border-ink sm:px-3 sm:text-sm"
              type="submit"
            >
              Go
            </Button>
          </form>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto min-h-[70vh] w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12"
      >
        {children}
      </main>
      <footer className="border-t border-line px-4 py-7 text-center text-xs leading-5 text-muted">
        AP® is a trademark registered by the College Board, which is not
        affiliated with, and does not endorse, this site.
      </footer>
    </div>
  );
}
