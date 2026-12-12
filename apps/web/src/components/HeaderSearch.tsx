'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function HeaderSearchForm({
  initialQuery,
  inputRef,
}: {
  initialQuery: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <form
      action="/search"
      method="get"
      role="search"
      className="flex min-h-11 min-w-0 gap-1 sm:w-64 sm:gap-2"
    >
      <label className="sr-only" htmlFor="site-search">
        Search courses and topics
      </label>
      <input
        id="site-search"
        name="q"
        type="search"
        defaultValue={initialQuery}
        ref={inputRef}
        placeholder="Search"
        className={[
          'min-w-0 flex-1 rounded-control border border-line bg-paper px-3 text-sm',
          'focus-visible:outline-2 focus-visible:outline-offset-2',
          'focus-visible:outline-ink',
        ].join(' ')}
      />
      <Button
        variant="secondary"
        className="min-h-11 rounded-control border border-line bg-paper px-3 text-sm font-semibold hover:border-ink"
        type="submit"
      >
        Go
      </Button>
    </form>
  );
}

/**
 * The header search box. It renders at once, with no Suspense fallback: a
 * `useSearchParams` boundary streamed a fallback form first and swapped in a new
 * one later, which threw away anything typed into the fallback (the search then
 * went out as `/search?q=`). The results page's query is filled in after
 * hydration instead.
 *
 * The effect only replaces text it wrote itself. Anything the student typed,
 * before hydration or while the next page was loading, stays.
 *
 * It re-runs only when the pathname changes. A client-side link from one
 * `/search?q=` URL to another would keep the old query in the box; today every
 * search is a full page load through the form, so that cannot happen.
 */
export function HeaderSearch() {
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  /** The value this effect last put in the box; null until it first runs. */
  const written = useRef<string | null>(null);
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    const untouched =
      written.current === null
        ? field.value === ''
        : field.value === written.current;
    if (!untouched) return;
    const query = new URLSearchParams(window.location.search).get('q') ?? '';
    field.value = query;
    written.current = query;
  }, [pathname]);
  return <HeaderSearchForm initialQuery="" inputRef={inputRef} />;
}
