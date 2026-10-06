import { describe, expect, it, vi } from 'vitest';
import {
  evaluateCases,
  scoreEvaluation,
  type GraderEvalCase,
} from '../scripts/grader-eval';

const cases: GraderEvalCase[] = [
  {
    questionId: 'biology-1.1-q09',
    answer: 'First answer',
    expectedPoints: [2, 0],
  },
  {
    questionId: 'psychology-1.1-q09',
    answer: 'Second answer',
    expectedPoints: [1],
  },
];

describe('grader evaluation scoring', () => {
  it('reports exact and within-one-point criterion agreement', () => {
    expect(scoreEvaluation(cases, [[1, 2], [1]])).toEqual({
      exactMatches: 1,
      withinOnePoint: 2,
      criterionCount: 3,
      exactRate: 1 / 3,
      withinOneRate: 2 / 3,
    });
  });

  it('evaluates each fixture answer through the supplied grader', async () => {
    const grader = vi.fn(async (item: GraderEvalCase) => ({
      criteria: (item.questionId.startsWith('biology') ? [1, 2] : [1]).map(
        (awarded) => ({ awarded, max: 2, feedback: 'Feedback' }),
      ),
      total: 0,
      max: 2,
      summary: 'Summary',
      model: 'stub',
    }));

    await expect(evaluateCases(cases, grader)).resolves.toMatchObject({
      exactMatches: 1,
      withinOnePoint: 2,
      criterionCount: 3,
    });
    expect(grader).toHaveBeenCalledTimes(2);
    expect(grader.mock.calls.map(([item]) => item.answer)).toEqual([
      'First answer',
      'Second answer',
    ]);
  });
});
