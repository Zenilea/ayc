import { describe, expect, it } from 'vitest';
import { questionStemTitle, searchEntries, type SearchEntry } from './search';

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

  it('keeps long snippets on word boundaries and adds at most one ellipsis', () => {
    const text = [
      'A careful review of '.repeat(8),
      'molecules are made of smaller pieces. ',
      'More detail follows. '.repeat(8),
    ].join('');
    const result = searchEntries(
      [
        {
          ...entries[0]!,
          text: [text],
        },
      ],
      'molecules',
    )[0]?.matchingText;

    expect(result).toContain('molecules');
    expect(result).toContain('…review of');
    expect(result).toMatch(/detail…$/);
    expect(result?.match(/…/g)).toHaveLength(2);
  });

  it('does not add an ellipsis after terminal punctuation', () => {
    const longText = [
      'x '.repeat(32),
      'molecules ',
      'word '.repeat(20),
      ' ends. ',
      'Later '.repeat(20),
    ].join('');
    const result = searchEntries(
      [{ ...entries[0]!, text: [longText] }],
      'molecules',
    )[0]?.matchingText;

    expect(result).toMatch(/\.$/);
  });

  it('uses the question stem as the result title and preserves inline math', () => {
    const question: SearchEntry = {
      courseSlug: 'calculus-bc',
      courseTitle: 'AP Calculus BC',
      topicTitle: 'Interpreting the Derivative',
      title: '1.2 practice question',
      kind: 'question',
      text: [
        'Find the value of $f(2)$ using the definition of the derivative.\nPart (a) Explain.',
      ],
      href: '/question',
    };
    expect(searchEntries([question], 'derivative')[0]?.title).toBe(
      'Find the value of $f(2)$ using the definition of the derivative.',
    );
    expect(searchEntries([question], 'derivative')[0]?.topicTitle).toBe(
      'Interpreting the Derivative',
    );
    const longTitle = questionStemTitle(
      'Explain the relationship between this model and the measured value $f(2)=4$, then discuss the result.',
    );
    expect(longTitle.length).toBeLessThanOrEqual(91);
    expect(longTitle.match(/\$/g)?.length ?? 0).toBe(2);
    expect(longTitle).toContain('$f(2)=4$');
    expect(longTitle.endsWith('…')).toBe(true);
  });
});
