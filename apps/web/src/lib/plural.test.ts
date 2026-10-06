import { describe, expect, it } from 'vitest';
import { matchingCardsLabel, pluralize } from './plural';

describe('shared count labels', () => {
  it('uses singular nouns for one and plural nouns otherwise', () => {
    expect(pluralize(1, 'question')).toBe('1 question');
    expect(pluralize(2, 'question')).toBe('2 questions');
    expect(matchingCardsLabel(1)).toBe('1 matching card');
    expect(matchingCardsLabel(2)).toBe('2 matching cards');
  });
});
