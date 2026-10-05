import { getTopics, loadCourses, type Course, type Topic } from '@ayc/content';

export type SearchEntry = {
  courseSlug: string;
  courseTitle: string;
  title: string;
  kind: 'course' | 'unit' | 'topic';
  text: string[];
  href: string;
};
export type SearchResult = SearchEntry & {
  score: number;
  matchingText: string;
};

function termsOf(query: string): string[] {
  return query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
}

/** All query terms must occur in the indexed text; title occurrences rank highest. */
export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
): SearchResult[] {
  const terms = termsOf(query);
  if (!terms.length) return [];
  return entries
    .flatMap((entry) => {
      const searchable = [entry.title, ...entry.text]
        .join(' ')
        .toLocaleLowerCase();
      if (!terms.every((term) => searchable.includes(term))) return [];
      const title = entry.title.toLocaleLowerCase();
      const titleHits = terms.filter((term) => title.includes(term)).length;
      const matched = [entry.title, ...entry.text].filter((part) =>
        terms.some((term) => part.toLocaleLowerCase().includes(term)),
      );
      return [
        {
          ...entry,
          score: titleHits,
          matchingText: [...new Set(matched)].join(' · ') || entry.title,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.courseTitle.localeCompare(b.courseTitle) ||
        a.title.localeCompare(b.title),
    );
}

async function buildIndex(): Promise<SearchEntry[]> {
  const courses = await loadCourses();
  const entries: SearchEntry[] = [];
  for (const course of courses) {
    entries.push({
      courseSlug: course.slug,
      courseTitle: course.title,
      title: course.title,
      kind: 'course',
      text: [],
      href: `/c/${course.slug}`,
    });
    for (const unit of course.units) {
      const unitTitle = `Unit ${unit.number}: ${unit.title}`;
      entries.push({
        courseSlug: course.slug,
        courseTitle: course.title,
        title: unitTitle,
        kind: 'unit',
        text: [course.title],
        href: `/c/${course.slug}/u/${unit.number}`,
      });
      const topics = await getTopics(course, unit.number);
      for (const topic of topics)
        entries.push(topicEntry(course, unitTitle, topic));
    }
  }
  return entries;
}

function topicEntry(
  course: Course,
  unitTitle: string,
  topic: Topic,
): SearchEntry {
  return {
    courseSlug: course.slug,
    courseTitle: course.title,
    title: topic.title,
    kind: 'topic',
    text: [course.title, unitTitle, ...topic.objectives, ...topic.keyIdeas],
    href: `/c/${course.slug}/u/${topic.id.split('.')[0]}/t/${topic.id}`,
  };
}

let indexPromise: Promise<SearchEntry[]> | undefined;
/** Content is read once per server process and reused for subsequent searches. */
export function getSearchIndex(): Promise<SearchEntry[]> {
  indexPromise ??= buildIndex();
  return indexPromise;
}
