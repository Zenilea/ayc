import {
  getQuestionBank,
  getTopics,
  loadCourses,
  type Course,
  type Topic,
} from '@ayc/content';

export type SearchKind =
  'course' | 'unit' | 'topic' | 'lesson' | 'flashcard' | 'question';

export type SearchEntry = {
  courseSlug: string;
  courseTitle: string;
  unitTitle?: string;
  title: string;
  kind: SearchKind;
  text: string[];
  cardTexts?: string[];
  href: string;
};
export type SearchResult = SearchEntry & {
  score: number;
  matchingText: string;
  matchingCount?: number;
};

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
  const start = Math.max(0, matchIndex - 65);
  const end = Math.min(source.length, start + 180);
  return `${start > 0 ? '…' : ''}${source.slice(start, end)}${end < source.length ? '…' : ''}`;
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
      return [
        {
          ...entry,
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
  const seenDecks = new Set<string>();
  return ranked.filter((result) => {
    if (result.kind !== 'lesson' && result.kind !== 'flashcard') return true;
    const key = `${result.kind}:${result.courseSlug}:${result.href}`;
    if (seenDecks.has(key)) return false;
    seenDecks.add(key);
    return true;
  });
}

function topicPath(course: Course, topic: Topic) {
  const unit = topic.id.split('.')[0];
  return `/c/${course.slug}/u/${unit}/t/${topic.id}`;
}

function topicEntries(course: Course, topic: Topic): SearchEntry[] {
  const href = topicPath(course, topic);
  const unit = course.units.find(
    (item) => item.number === Number(topic.id.split('.')[0]),
  );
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
      const [topicLists, bank] = await Promise.all([
        Promise.all(course.units.map((unit) => getTopics(course, unit.number))),
        getQuestionBank(course),
      ]);
      const topics = topicLists.flat();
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
          title: `${question.topicId} practice question`,
          kind: 'question',
          text: [question.stem],
          href: `/c/${course.slug}/u/${question.topicId.split('.')[0]}/t/${question.topicId}`,
        });
      }
      return entries;
    }),
  );
  return courseEntries.flat();
}

let indexPromise: Promise<SearchEntry[]> | undefined;
/** Content is read once per server process and reused for subsequent searches. */
export function getSearchIndex(): Promise<SearchEntry[]> {
  indexPromise ??= buildIndex();
  return indexPromise;
}
