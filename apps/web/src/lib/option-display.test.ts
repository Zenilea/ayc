import { describe, expect, it } from 'vitest';
import {
  displayedOptionLetter,
  translateOptionReferences,
} from './option-display';

const shuffledOptions = [
  { key: 'C' },
  { key: 'A' },
  { key: 'D' },
  { key: 'B' },
];

describe('displayed option letters', () => {
  it('maps a shuffled option order to A, B, C, D while retaining stored keys', () => {
    expect(
      shuffledOptions.map((option) =>
        displayedOptionLetter(shuffledOptions, option.key),
      ),
    ).toEqual(['A', 'B', 'C', 'D']);
    expect(shuffledOptions.map((option) => option.key)).toEqual([
      'C',
      'A',
      'D',
      'B',
    ]);
  });

  it('translates feedback and explicit option references into displayed letters', () => {
    expect(
      translateOptionReferences(
        'Not quite. The answer is C. You chose A; see option D.',
        shuffledOptions,
      ),
    ).toBe('Not quite. The answer is A. You chose B; see option C.');
  });
});
