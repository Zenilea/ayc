export type SearchKind =
  'course' | 'unit' | 'topic' | 'lesson' | 'flashcard' | 'question';

export type SearchEntry = {
  courseSlug: string;
  courseTitle: string;
  unitTitle?: string;
  topicTitle?: string;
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
