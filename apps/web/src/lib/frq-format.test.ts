import { describe, expect, it } from 'vitest';
import {
  criterionFeedbackForAnswer,
  formatCriterionResult,
  formatPointScore,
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
  it('hides feedback for an explicitly unanswered response', () => {
    expect(
      criterionFeedbackForAnswer('unanswered', 'No answer was submitted.'),
    ).toBeNull();
    expect(
      criterionFeedbackForAnswer('unanswered', 'Add a specific idea.'),
    ).toBeNull();
  });

  it('keeps grader feedback for a submitted response', () => {
    expect(criterionFeedbackForAnswer('submitted', 'Good explanation.')).toBe(
      'Good explanation.',
    );
  });
});

describe('formatPointScore', () => {
  it('formats point totals with the right plural form', () => {
    expect(formatPointScore(1, 1)).toBe('1 of 1 point');
    expect(formatPointScore(2, 3)).toBe('2 of 3 points');
  });
});
