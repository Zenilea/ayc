import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  groupMockQuestionResults,
  hasEnoughQuestions,
  mcqPartScoreCopy,
  mockPartTitle,
} from './mock-report';

describe('mock exam report helpers', () => {
  it('formats durations as short human-readable units', () => {
    expect(formatDuration(65_000)).toBe('1 min 5 s');
    expect(formatDuration(60_000)).toBe('1 min');
    expect(formatDuration(9_000)).toBe('9 s');
  });

  it('requires at least three questions before reporting an accuracy estimate', () => {
    expect(hasEnoughQuestions(2)).toBe(false);
    expect(hasEnoughQuestions(3)).toBe(true);
  });

  it('reports unanswered part coverage without implying a score', () => {
    expect(mcqPartScoreCopy(0, 15, 0)).toBe('0 of 15 answered');
    expect(mcqPartScoreCopy(3, 15, 2)).toBe('3 of 15 answered, 2 correct');
  });

  it('formats part titles from the full plan identifier', () => {
    expect(mockPartTitle('part-a')).toBe('Part A');
    expect(mockPartTitle('part-long-label')).toBe('Part LONG-LABEL');
    expect(mockPartTitle('section-i')).toBeNull();
  });

  it('groups one scored question set by unit and topic', () => {
    const grouped = groupMockQuestionResults(
      ['q1', 'q2'],
      new Map([
        ['q1', { topicId: '1.1' }],
        ['q2', { topicId: '1.2' }],
      ]),
      {
        q1: { answered: true, correct: true },
        q2: { answered: false, correct: false },
      },
    );

    expect(grouped.byUnit.get(1)).toEqual({
      correct: 1,
      total: 2,
      answered: 1,
    });
    expect(grouped.byTopic.get('1.2')).toEqual({
      correct: 0,
      total: 1,
      answered: 0,
    });
  });
});
