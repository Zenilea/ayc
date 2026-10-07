import { describe, expect, it } from 'vitest';
import {
  criterionFeedbackForAnswer,
  formatCriterionResult,
  formatPointScore,
} from './frq-format';
import { frqDisplayLabel } from './frq-label';
import { mockFrqAnswerStatus } from '@ayc/db';
import { FrqTypeNames, FrqTypeSchema } from '@ayc/content';

describe('frqDisplayLabel', () => {
  it('names typed exam formats and labels untyped practice by points', () => {
    expect(frqDisplayLabel('mathematical-routines', 10)).toBe(
      'Exam FRQ: Mathematical routines, 10 points',
    );
    expect(frqDisplayLabel(undefined, 5)).toBe(
      'Short-answer practice, 5 points',
    );
    expect(frqDisplayLabel(undefined, 1)).toBe(
      'Short-answer practice, 1 point',
    );
  });

  it('has a non-empty display name for every typed exam FRQ', () => {
    for (const frqType of FrqTypeSchema.options) {
      expect(FrqTypeNames[frqType]).toBeTruthy();
      expect(frqDisplayLabel(frqType, 10)).not.toContain(
        'Short-answer practice',
      );
    }
  });
});

describe('legacy mock FRQ grades', () => {
  it('uses the saved answer when an older grade has no answer status field', () => {
    const oldGrade = { status: 'graded', total: 0, max: 4 };
    expect(oldGrade).not.toHaveProperty('answerStatus');
    expect(
      criterionFeedbackForAnswer(
        mockFrqAnswerStatus(''),
        'A generated feedback field should stay hidden.',
      ),
    ).toBeNull();
    expect(mockFrqAnswerStatus('A saved response')).toBe('submitted');
  });
});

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
