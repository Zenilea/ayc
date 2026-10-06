'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SearchKind, SearchResult } from '@/lib/search-types';
import { matchingCardsLabel } from '@/lib/plural';

const INITIAL_RESULTS = 3;

export type SearchResultGroupView = {
  kind: SearchKind;
  title: string;
  results: Array<
    Pick<
      SearchResult,
      | 'courseTitle'
      | 'href'
      | 'kind'
      | 'matchingCount'
      | 'matchingText'
      | 'topicTitle'
      | 'title'
      | 'unitTitle'
    > & { accessibleTitle?: string }
  >;
};

export function SearchResultGroups({
  groups,
}: {
  groups: SearchResultGroupView[];
}) {
  const [expanded, setExpanded] = useState<Set<SearchKind>>(() => new Set());

  function toggle(kind: SearchKind) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  return (
    <div className="space-y-8">
      {groups.map((group) => {
        const isExpanded = expanded.has(group.kind);
        const visibleResults = isExpanded
          ? group.results
          : group.results.slice(0, INITIAL_RESULTS);

        return (
          <section key={group.kind} aria-label={group.title}>
            <h2 className="mb-3 font-display text-2xl font-extrabold">
              {group.title}{' '}
              <span className="text-muted">({group.results.length})</span>
            </h2>
            <ul className="space-y-2">
              {visibleResults.map((result, index) => {
                const id = `search-${group.kind}-${index}`;
                return (
                  <li key={`${result.kind}:${result.href}:${index}`}>
                    <Link
                      href={result.href}
                      aria-label={result.accessibleTitle}
                      aria-labelledby={
                        result.accessibleTitle ? undefined : `${id}-title`
                      }
                      aria-describedby={`${id}-details`}
                      className="block min-h-12 rounded-panel border border-line bg-paper p-4 hover:border-ink"
                    >
                      <span id={`${id}-title`} className="font-semibold">
                        {result.title}
                        {result.kind === 'flashcard' && (
                          <>: {matchingCardsLabel(result.matchingCount ?? 0)}</>
                        )}
                      </span>
                      <span
                        id={`${id}-details`}
                        className="mt-1 block text-sm leading-6 text-muted"
                      >
                        {result.courseTitle}
                        {result.unitTitle && `, ${result.unitTitle}`}.{' '}
                        {result.topicTitle && `${result.topicTitle}. `}
                        {result.matchingText}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {group.results.length > INITIAL_RESULTS && (
              <button
                type="button"
                className={[
                  'mt-3 min-h-11 rounded-control px-3 text-sm font-semibold underline',
                  'underline-offset-2 hover:text-ink',
                ].join(' ')}
                aria-expanded={isExpanded}
                onClick={() => toggle(group.kind)}
              >
                {isExpanded ? 'Show fewer' : `Show all ${group.results.length}`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
