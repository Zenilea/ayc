import { describe, expect, it } from 'vitest';
import { formatDuration, hasEnoughQuestions } from './mock-report';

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
});
