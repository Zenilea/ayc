'use client';

import { Suspense } from 'react';
import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { searchUrl } from '@/lib/search-url';

function SearchForm() {
  const searchParams = useSearchParams();
  const query = searchParams.get('q') ?? '';
  return <SearchFormInput key={query} initialQuery={query} />;
}

function SearchFormInput({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(searchUrl(query));
  }

  return (
    <form
      onSubmit={search}
      role="search"
      className="flex min-h-11 min-w-0 gap-1 sm:w-64 sm:gap-2"
    >
      <label className="sr-only" htmlFor="site-search">
        Search courses and topics
      </label>
      <input
        id="site-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search"
        className="min-w-0 flex-1 rounded-control border border-line bg-paper px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
    <Suspense
      fallback={
        <form
          action="/search"
          method="get"
          role="search"
          className="flex min-h-11 gap-1"
        >
          <label className="sr-only" htmlFor="site-search-fallback">
            Search courses and topics
          </label>
          <input
            id="site-search-fallback"
            name="q"
            type="search"
            placeholder="Search"
            className="min-w-0 flex-1 rounded-control border border-line bg-paper px-3 text-sm"
          />
        </form>
      }
    >
      <SearchForm />
    </Suspense>
  );
}
