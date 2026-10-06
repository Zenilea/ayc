import {
  getCourseTopics,
  getQuestionBank,
  loadCourses,
  unitOf,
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
  return ranked;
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
