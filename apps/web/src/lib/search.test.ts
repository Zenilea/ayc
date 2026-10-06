import { describe, expect, it } from 'vitest';
import { searchEntries, type SearchEntry } from './search';

const entries: SearchEntry[] = [
  {
    courseSlug: 'psychology',
    courseTitle: 'AP Psychology',
    title: 'Memory',
    kind: 'topic',
    text: ['AP Psychology', 'Encoding and retrieval practice'],
    href: '/memory',
  },
  {
    courseSlug: 'psychology',
    courseTitle: 'AP Psychology',
    title: 'Memory strategies',
    kind: 'topic',
    text: ['AP Psychology', 'Encoding'],
    href: '/strategies',
  },
  {
    courseSlug: 'physics-1',
    courseTitle: 'AP Physics 1',
    title: 'Memory',
    kind: 'topic',
    text: ['AP Physics 1', 'Encoding'],
    href: '/physics-memory',
  },
  {
    courseSlug: 'psychology',
    courseTitle: 'AP Psychology',
    title: 'Consolidation',
    kind: 'topic',
    text: ['AP Psychology', 'Memory retrieval'],
    href: '/consolidation',
  },
];

describe('site search', () => {
  it('matches every query term without case sensitivity', () => {
    expect(
      new Set(
        searchEntries(entries, 'MEMORY encoding').map((entry) => entry.href),
      ),
    ).toEqual(new Set(['/strategies', '/memory', '/physics-memory']));
    expect(
      searchEntries(entries, 'AP Psychology strategies').map(
        (entry) => entry.href,
      ),
    ).toEqual(['/strategies']);
    expect(searchEntries(entries, 'memory missing')).toEqual([]);
  });

  it('ranks title matches above body-only matches', () => {
    const results = searchEntries(entries, 'memory strategies');
    expect(results.map((entry) => entry.href)).toEqual(['/strategies']);
    const mixed = searchEntries(entries, 'memory retrieval');
    expect(mixed.map((entry) => entry.href)).toEqual([
      '/memory',
      '/consolidation',
    ]);
  });

  it('uses matching body text for snippets instead of repeating the title', () => {
    const result = searchEntries(entries, 'retrieval')[0];
    expect(result?.title).toBe('Consolidation');
    expect(result?.matchingText).toBe('Memory retrieval');
  });

  it('collapses lesson and flashcard hits to one result per topic destination', () => {
    const topicEntries: SearchEntry[] = [
      {
        courseSlug: 'psychology',
        courseTitle: 'AP Psychology',
        unitTitle: 'Biological Bases of Behavior',
        title: 'Memory lesson',
        kind: 'lesson',
        text: ['Memory retrieval'],
        href: '/topic',
      },
      {
        courseSlug: 'psychology',
        courseTitle: 'AP Psychology',
        unitTitle: 'Biological Bases of Behavior',
        title: 'Memory lesson',
        kind: 'lesson',
        text: ['Retrieval strategies'],
        href: '/topic',
      },
      {
        courseSlug: 'psychology',
        courseTitle: 'AP Psychology',
        unitTitle: 'Biological Bases of Behavior',
        title: 'Memory flashcards',
        kind: 'flashcard',
        text: ['Retrieval practice', 'Encoding review'],
        cardTexts: ['Retrieval practice', 'Encoding review', 'Retrieval cues'],
        href: '/topic/flashcards',
      },
      {
        courseSlug: 'psychology',
        courseTitle: 'AP Psychology',
        unitTitle: 'Biological Bases of Behavior',
        title: 'Memory flashcards',
        kind: 'flashcard',
        text: ['Retrieval cues'],
        cardTexts: ['Retrieval cues'],
        href: '/topic/flashcards',
      },
    ];

    const results = searchEntries(topicEntries, 'retrieval');
    expect(results.filter((result) => result.kind === 'lesson')).toHaveLength(
      1,
    );
    const deck = results.filter((result) => result.kind === 'flashcard');
    expect(deck).toHaveLength(1);
    expect(deck[0]?.matchingCount).toBe(2);
    expect(deck[0]?.matchingText).toBe('Retrieval practice');
  });
});
