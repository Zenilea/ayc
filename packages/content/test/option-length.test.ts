import { describe, expect, it } from 'vitest';
import { longestCorrectOptionShare, QuestionSchema } from '../src/schema.js';

function mcq(id: string, correct: string, distractor: string) {
  return QuestionSchema.parse({
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem: 'Choose the answer.',
    options: [
      { key: 'A', text: correct, rationale: '' },
      { key: 'B', text: distractor, rationale: '' },
    ],
    answer: 'A',
    difficulty: 1,
    source: 'generated',
  });
}

describe('longest correct option share', () => {
  it('counts only uniquely longest correct options and excludes ties', () => {
    const result = longestCorrectOptionShare([
      mcq('q1', 'longest answer', 'short'),
      mcq('q2', 'same size', 'same size'),
      mcq('q3', 'short', 'longer distractor'),
    ]);

    expect(result).toEqual({
      longestCorrect: 1,
      multipleChoice: 3,
      share: 1 / 3,
    });
  });

  it('returns zero for an empty multiple-choice set', () => {
    expect(longestCorrectOptionShare([])).toEqual({
      longestCorrect: 0,
      multipleChoice: 0,
      share: 0,
    });
  });
});
