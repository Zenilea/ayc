import { describe, expect, it } from 'vitest';
import {
  criterionFeedbackForAnswer,
  formatCriterionResult,
} from './frq-format';

describe('formatCriterionResult', () => {
  it.each([
    ['pathway.', 0, 1, { heading: 'pathway', score: '0 of 1 point' }],
    ['pathway:', 1, 1, { heading: 'pathway', score: '1 of 1 point' }],
    [
      'Explain the steps',
      2,
      3,
      { heading: 'Explain the steps', score: '2 of 3 points' },
    ],
  ])(
    'formats criterion %s with singular or plural points',
    (criterion, awarded, max, expected) => {
      expect(formatCriterionResult(criterion, awarded, max)).toEqual(expected);
    },
  );
});

describe('criterionFeedbackForAnswer', () => {
  it('hides repeated no-answer feedback already shown in the report', () => {
    expect(
      criterionFeedbackForAnswer('', 'No answer was submitted.'),
    ).toBeNull();
    expect(criterionFeedbackForAnswer('   ', 'No answer submitted')).toBeNull();
  });

  it('keeps useful feedback for an empty answer and feedback for a submitted answer', () => {
    expect(criterionFeedbackForAnswer('', 'Add a specific idea.')).toBe(
      'Add a specific idea.',
    );
    expect(criterionFeedbackForAnswer('Response', 'Good explanation.')).toBe(
      'Good explanation.',
    );
  });
});
