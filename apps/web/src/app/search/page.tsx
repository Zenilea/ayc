import Link from 'next/link';
import { EmptyState } from '@/components/EmptyState';
import { getSearchIndex, searchEntries } from '@/lib/search';

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const query = (await searchParams).q?.trim() ?? '';
  const results = query ? searchEntries(await getSearchIndex(), query) : [];
  const kinds = [
    'topic',
    'lesson',
    'flashcard',
    'question',
    'unit',
    'course',
  ] as const;
  const groups = kinds
    .map((kind) => ({
      kind,
      title: {
        topic: 'Topics',
        lesson: 'Lessons',
        flashcard: 'Flashcards',
        question: 'Practice questions',
        unit: 'Units',
        course: 'Courses',
      }[kind],
      results: results.filter((result) => result.kind === kind),
    }))
    .filter((group) => group.results.length > 0);

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-8">
        <h1 className="font-display text-4xl font-extrabold">Search</h1>
        {query && (
          <p className="mt-3 leading-7 text-muted">Results for “{query}”</p>
        )}
      </header>
      {!query ? (
        <EmptyState title="Search courses and topics">
          Enter a course, unit, topic, objective, or key idea in the search box
          above.
        </EmptyState>
      ) : groups.length === 0 ? (
        <EmptyState title="No matches found">
          Try a shorter phrase or a different topic name. Search checks course
          content, objectives, and key ideas.
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.kind} aria-labelledby={`results-${group.kind}`}>
              <h2
                id={`results-${group.kind}`}
                className="mb-3 font-display text-2xl font-extrabold"
              >
                {group.title}
              </h2>
              <ul className="space-y-2">
                {group.results.map((result, index) => {
                  const id = `search-${group.kind}-${index}`;
                  return (
                    <li key={`${result.kind}:${result.href}:${index}`}>
                      <Link
                        href={result.href}
                        aria-labelledby={`${id}-title`}
                        aria-describedby={`${id}-details`}
                        className="block min-h-12 rounded-panel border border-line bg-paper p-4 hover:border-ink"
                      >
                        <span id={`${id}-title`} className="font-semibold">
                          {result.title}
                          {result.kind === 'flashcard' && (
                            <>: {result.matchingCount} matching cards</>
                          )}
                        </span>
                        <span
                          id={`${id}-details`}
                          className="mt-1 block text-sm leading-6 text-muted"
                        >
                          {result.courseTitle}
                          {result.unitTitle && `, ${result.unitTitle}`}.{' '}
                          {result.matchingText}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
