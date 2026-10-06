'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';

function SearchFormWithQuery() {
  const searchParams = useSearchParams();
  const query = searchParams.get('q') ?? '';
  return <HeaderSearchForm key={query} initialQuery={query} />;
}

export function HeaderSearchForm({ initialQuery }: { initialQuery: string }) {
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

export function HeaderSearch() {
  return (
    <Suspense fallback={<HeaderSearchForm initialQuery="" />}>
      <SearchFormWithQuery />
    </Suspense>
  );
}
