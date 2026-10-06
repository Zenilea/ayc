import { EmptyState } from '@/components/EmptyState';
import {
  getSearchIndex,
  searchEntries,
  type SearchKind,
  type SearchResult,
} from '@/lib/search';
import {
  SearchResultGroups,
  type SearchResultGroupView,
} from './SearchResultGroups';

type SearchGroup = {
  kind: SearchKind;
  title: string;
  results: SearchResult[];
};

function presentGroups(groups: SearchGroup[]): SearchResultGroupView[] {
  return groups.map(({ kind, title, results }) => ({
    kind,
    title,
    results: results.map(
      ({
        courseTitle,
        href,
        kind: resultKind,
        matchingCount,
        matchingText,
        text,
        topicTitle,
        title: resultTitle,
        unitTitle,
      }) => ({
        courseTitle,
        href,
        kind: resultKind,
        matchingCount,
        matchingText,
        accessibleTitle:
          resultKind === 'question'
            ? (text[0]?.split(/\r?\n/, 1)[0]?.trim() ?? resultTitle)
            : undefined,
        topicTitle,
        title: resultTitle,
        unitTitle,
      }),
    ),
  }));
}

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
        <SearchResultGroups groups={presentGroups(groups)} />
      )}
    </div>
  );
}
