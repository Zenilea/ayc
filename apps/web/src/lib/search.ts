import {
  getCourseTopics,
  getQuestionBank,
  loadCourses,
  unitOf,
  type Course,
  type Topic,
} from '@ayc/content';
import type { SearchEntry, SearchResult } from './search-types';

export type { SearchEntry, SearchKind, SearchResult } from './search-types';

function termsOf(query: string): string[] {
  return query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
}

function matchingSnippet(entry: SearchEntry, terms: string[]): string {
  const bodyText = entry.text.filter((part) => part !== entry.courseTitle);
  const body = bodyText.find((part) =>
    terms.some((term) => part.toLocaleLowerCase().includes(term)),
  );
  const source = body ?? bodyText[0] ?? entry.title;
  if (source.length <= 180) return source;
  const matchIndex = terms.reduce((index, term) => {
    const found = source.toLocaleLowerCase().indexOf(term);
    return found < 0 ? index : Math.min(index, found);
  }, source.length);
  const rawStart = Math.max(0, matchIndex - 65);
  const start = startOfWord(source, rawStart);
  const rawEnd = Math.min(source.length, start + 180);
  const end = endOfWord(source, rawEnd);
  const snippet = source.slice(start, end).trim();
  const prefix = start > 0 ? '…' : '';
  const suffix = needsEllipsis(source, end, snippet) ? '…' : '';
  return `${prefix}${snippet}${suffix}`;
}

function startOfWord(text: string, index: number): number {
  let boundary = Math.min(index, text.length);
  while (boundary > 0 && !/\s/.test(text[boundary - 1] ?? '')) {
    boundary -= 1;
  }
  while (boundary < text.length && /\s/.test(text[boundary] ?? '')) {
    boundary += 1;
  }
  return boundary;
}

function endOfWord(text: string, index: number): number {
  if (index >= text.length || /\s/.test(text[index] ?? '')) return index;
  let boundary = index;
  while (boundary < text.length && !/\s/.test(text[boundary] ?? '')) {
    boundary += 1;
  }
  return boundary;
}

function needsEllipsis(source: string, end: number, snippet: string): boolean {
  return end < source.length && !/[.!?…]$/.test(snippet);
}

/** All query terms must occur in the indexed text; title occurrences rank highest. */
export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
): SearchResult[] {
  const terms = termsOf(query);
  if (!terms.length) return [];
  const ranked = entries
    .flatMap((entry) => {
      const searchable = [entry.title, ...entry.text]
        .join(' ')
        .toLocaleLowerCase();
      if (!terms.every((term) => searchable.includes(term))) return [];
      const title = entry.title.toLocaleLowerCase();
      const titleHits = terms.filter((term) => title.includes(term)).length;
      const matchingCount = entry.cardTexts?.filter((cardText) =>
        terms.every((term) => cardText.toLocaleLowerCase().includes(term)),
      ).length;
      const resultTitle =
        entry.kind === 'question'
          ? questionStemTitle(entry.text[0] ?? entry.title)
          : entry.title;
      return [
        {
          ...entry,
          title: resultTitle,
          score: titleHits,
          matchingText: matchingSnippet(entry, terms),
          ...(entry.cardTexts
            ? {
                matchingCount: matchingCount || entry.cardTexts.length,
              }
            : {}),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.courseTitle.localeCompare(b.courseTitle) ||
        a.title.localeCompare(b.title),
    );
  return ranked;
}

/** Keep the first authored stem line intact, including any inline math. */
export function questionStemTitle(stem: string, limit = 90): string {
  const firstLine = stem.split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (firstLine.length <= limit) return firstLine;

  let title = '';
  const tokens = firstLine.match(/\$[^$]+\$|[^$]+/g) ?? [];
  for (const token of tokens) {
    if (title.length + token.length <= limit) {
      title += token;
      continue;
    }
    if (!token.startsWith('$')) {
      const available = limit - title.length;
      const candidate = token.slice(0, available);
      const boundary = candidate.lastIndexOf(' ');
      title += boundary > 0 ? candidate.slice(0, boundary) : candidate;
    }
    break;
  }
  return `${title.trimEnd()}…`;
}

function topicPath(course: Course, topic: Topic) {
  const unit = unitOf(topic.id);
  return `/c/${course.slug}/u/${unit}/t/${topic.id}`;
}

function topicEntries(course: Course, topic: Topic): SearchEntry[] {
  const href = topicPath(course, topic);
  const unit = course.units.find((item) => item.number === unitOf(topic.id));
  const context = [course.title, unit?.title ?? ''];
  const entries: SearchEntry[] = [
    {
      courseSlug: course.slug,
      courseTitle: course.title,
      unitTitle: unit?.title,
      title: topic.title,
      kind: 'topic',
      text: [...context, ...topic.objectives, ...topic.keyIdeas],
      href,
    },
  ];
  if (topic.lesson) {
    entries.push({
      courseSlug: course.slug,
      courseTitle: course.title,
      unitTitle: unit?.title,
      title: `${topic.title} lesson`,
      kind: 'lesson',
      text: [...context, topic.lesson.explanation, topic.lesson.example.prompt],
      href,
    });
  }
  const cards = topic.flashcards ?? [];
  if (cards.length > 0) {
    entries.push({
      courseSlug: course.slug,
      courseTitle: course.title,
      unitTitle: unit?.title,
      title: `${topic.title} flashcards`,
      kind: 'flashcard',
      text: [...cards.map((card) => card.front), ...context],
      cardTexts: cards.map((card) => card.front),
      href: `${href}/flashcards`,
    });
  }
  return entries;
}

async function buildIndex(): Promise<SearchEntry[]> {
  const courses = await loadCourses();
  const courseEntries = await Promise.all(
    courses.map(async (course) => {
      const [topics, bank] = await Promise.all([
        getCourseTopics(course),
        getQuestionBank(course),
      ]);
      const entries: SearchEntry[] = [
        {
          courseSlug: course.slug,
          courseTitle: course.title,
          title: course.title,
          kind: 'course',
          text: [],
          href: `/c/${course.slug}`,
        },
      ];
      const unitTitles = new Map(
        course.units.map((unit) => [unit.number, unit.title]),
      );
      const topicTitles = new Map(
        topics.map((topic) => [topic.id, topic.title]),
      );
      for (const unit of course.units) {
        entries.push({
          courseSlug: course.slug,
          courseTitle: course.title,
          title: `Unit ${unit.number}: ${unit.title}`,
          kind: 'unit',
          text: [course.title],
          href: `/c/${course.slug}/u/${unit.number}`,
        });
      }
      for (const topic of topics) entries.push(...topicEntries(course, topic));
      for (const question of bank?.all ?? []) {
        entries.push({
          courseSlug: course.slug,
          courseTitle: course.title,
          unitTitle: unitTitles.get(unitOf(question.topicId)),
          topicTitle: topicTitles.get(question.topicId),
          title: `${question.topicId} practice question`,
          kind: 'question',
          text: [question.stem],
          href: `/c/${course.slug}/u/${unitOf(question.topicId)}/t/${question.topicId}`,
        });
      }
      return entries;
    }),
  );
  return courseEntries.flat();
}

let productionIndexPromise: Promise<SearchEntry[]> | undefined;
/** The content package owns file-stamp invalidation in development. */
export function getSearchIndex(): Promise<SearchEntry[]> {
  if (process.env.NODE_ENV !== 'production') return buildIndex();
  productionIndexPromise ??= buildIndex();
  return productionIndexPromise;
}
