'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function HeaderSearchForm({
  initialQuery,
  inputRef,
  onInput,
}: {
  initialQuery: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onInput?: () => void;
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
        onInput={onInput}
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
 * hydration instead, unless the student has already started typing.
 */
export function HeaderSearch() {
  const pathname = usePathname();
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = useRef(false);
  const shownPath = useRef<string | null>(null);
  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    const firstRun = shownPath.current === null;
    const navigated = !firstRun && shownPath.current !== pathname;
    shownPath.current = pathname;
    if (navigated) typed.current = false;
    // Text typed before hydration fires no React onInput; keep it too.
    if (firstRun && field.value !== '') typed.current = true;
    if (typed.current) return;
    field.value = new URLSearchParams(window.location.search).get('q') ?? '';
  }, [pathname]);
  return (
    <HeaderSearchForm
      initialQuery=""
      inputRef={inputRef}
      onInput={() => {
        typed.current = true;
      }}
    />
  );
}
