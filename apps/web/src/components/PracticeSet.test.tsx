import { describe, expect, it } from 'vitest';
import {
  answerOutcomeFromResume,
  shuffleOptions,
  type ResumedAnswer,
} from '@/lib/practice-types';

describe('shuffleOptions', () => {
  it('preserves every option and changes the order for repeated review', () => {
    const options = ['A', 'B', 'C', 'D'];
    const shuffled = shuffleOptions(options, 'review');
    const repeated = shuffleOptions(options, 'review');

    expect(shuffled).toHaveLength(4);
    expect([...shuffled].sort()).toEqual(options);
    expect(shuffled).not.toEqual(options);
    expect(repeated).toEqual(shuffled);
    expect(options).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('answerOutcomeFromResume', () => {
  it('keeps correctness on multiple-choice answers and marks free response by kind', () => {
    const mcq: ResumedAnswer = {
      questionId: 'q1',
      answer: 'B',
      reveal: {
        kind: 'mcq',
        correct: false,
        answer: 'A',
        rationales: { A: 'Key', B: 'Picked' },
      },
    };
    const frq: ResumedAnswer = {
      questionId: 'q2',
      answer: 'Work shown',
      reveal: { kind: 'frq', rubric: [] },
    };

    expect(answerOutcomeFromResume(mcq)).toEqual({
      kind: 'mcq',
      correct: false,
    });
    expect(answerOutcomeFromResume(frq)).toEqual({ kind: 'frq' });
  });
});
