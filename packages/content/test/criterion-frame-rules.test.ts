import { describe, expect, it } from 'vitest';
import { checkCriterionFrameQuality } from '../src/criterion-frame-rules.js';
import type { Question } from '../src/schema.js';

function rubricQuestion(id: string, criteria: string[]): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'frq',
    stem: 'Explain the result.',
    difficulty: 2,
    source: 'generated',
    rubric: criteria.map((criterion) => ({ points: 1, criterion })),
  };
}

describe('criterion frame quality', () => {
  it('flags a four-word opening shared by over ten percent of criteria', () => {
    const questions = [
      ...Array.from({ length: 10 }, (_, index) =>
        rubricQuestion(`repeated-${index}`, ['Earn the point by calculating.']),
      ),
      rubricQuestion('other-a', ['Identifies the independent variable.']),
      rubricQuestion('other-b', ['Explains the measured outcome.']),
    ];

    expect(checkCriterionFrameQuality('calculus-bc', questions)).toEqual([
      expect.objectContaining({
        rule: 'criterion-frame',
        course: 'calculus-bc',
        questionIds: expect.arrayContaining(['repeated-0', 'repeated-9']),
        message: expect.stringContaining('10/12 criteria'),
      }),
    ]);
  });

  it('keeps College Board style openings distinct when their verbs vary', () => {
    const verbs = [
      'Identifies',
      'Explains',
      'Calculates',
      'States',
      'Describes',
      'Justifies',
      'Predicts',
      'Evaluates',
      'Derives',
      'Compares',
      'Defines',
      'Applies',
    ];
    const questions = verbs.map((verb, index) =>
      rubricQuestion(`varied-${index}`, [`${verb} the result using evidence.`]),
    );

    expect(checkCriterionFrameQuality('biology', questions)).toEqual([]);
  });
});
