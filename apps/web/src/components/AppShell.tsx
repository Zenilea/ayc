import Link from 'next/link';
import type { Course } from '@ayc/content';
import { HydrationMarker } from './HydrationMarker';
import { HeaderSearch } from './HeaderSearch';

export function AppShell({
  courses,
  children,
}: {
  courses: Course[];
  children: React.ReactNode;
}) {
  const navLinkClassName = [
    'inline-flex min-h-11 items-center rounded-control px-1.5',
    'text-xs font-semibold hover:bg-soft sm:px-3 sm:text-sm',
  ].join(' ');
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
        <div
          className={[
            'mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-1',
            'px-2 py-1 sm:min-h-16 sm:flex-nowrap sm:justify-between',
            'sm:gap-3 sm:px-6 sm:py-0',
          ].join(' ')}
        >
          <Link
            href="/"
            className={[
              'font-display flex min-h-11 shrink-0 items-center gap-1',
              'rounded-control text-xl font-extrabold tracking-tight',
              'sm:gap-2 sm:text-2xl',
            ].join(' ')}
            aria-label="AYC home"
          >
            <span
              className={[
                'flex size-8 items-center justify-center rounded-control',
                'bg-ink text-sm text-primary-foreground sm:size-9',
              ].join(' ')}
            >
              A
            </span>
            <span>AYC</span>
          </Link>
          <nav
            aria-label="Main navigation"
            className="flex shrink-0 items-center gap-0 sm:gap-3"
          >
            <details className="group relative">
              <summary
                className={[
                  'flex min-h-11 cursor-pointer list-none items-center',
                  'rounded-control px-2 text-xs font-semibold hover:bg-soft',
                  'focus-visible:outline-offset-2 sm:gap-2 sm:px-3 sm:text-sm',
                ].join(' ')}
              >
                Courses{' '}
                <span aria-hidden="true" className="hidden sm:inline">
                  ⌄
                </span>
              </summary>
              <div
                className={[
                  'absolute left-0 top-full mt-2 w-64 rounded-panel',
                  'border border-line bg-paper p-2 shadow-card',
                  'sm:left-auto sm:right-0',
                ].join(' ')}
              >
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
            <Link className={navLinkClassName} href="/review">
              Review
            </Link>
            <Link className={navLinkClassName} href="/me">
              <span className="sm:hidden">Me</span>
              <span className="hidden sm:inline">My learning</span>
            </Link>
            <Link className={navLinkClassName} href="/plan">
              Plan
            </Link>
            <Link className={navLinkClassName} href="/tutor">
              Tutor
            </Link>
          </nav>
          <div className="order-3 basis-full sm:order-none sm:basis-auto">
            <HeaderSearch />
          </div>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto min-h-[70vh] w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12"
      >
        {children}
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-xs leading-5 text-muted">
        AP® is a trademark registered by the College Board, which is not
        affiliated with, and does not endorse, this site.
      </footer>
    </div>
  );
}
