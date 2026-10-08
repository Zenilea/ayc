import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkRubricPartLabelsQuality } from '../src/rubric-part-label-rules.js';

function frq(
  id: string,
  stem: string,
  criteria: string[],
): Extract<Question, { kind: 'frq' }> {
  return {
    id,
    topicId: '1.1',
    kind: 'frq',
    stem,
    difficulty: 2,
    source: 'generated',
    rubric: criteria.map((criterion, index) => ({
      points: 1,
      criterion,
      scoringNotes: { acceptable: [`answer ${index}`], unacceptable: [] },
    })),
  };
}

describe('rubric part labels', () => {
  it('accepts criteria whose labels all appear in the stem', () => {
    const question = frq('biology-1.1-q09', 'x. (a) One. (b) Two. (c) Three.', [
      '(a) First.',
      '(b) Second.',
      '(c) Third.',
    ]);
    expect(checkRubricPartLabelsQuality('biology', [question])).toEqual([]);
  });

  it('rejects a criterion labelled with a part the stem never asks for', () => {
    // The real biology-1.1-q09 regression: four criteria, but the stem asked
    // only (a), (b) and (c), so "(d)" pointed a grader at a missing part.
    const question = frq('biology-1.1-q09', 'x. (a) One. (b) Two. (c) Three.', [
      '(a) First.',
      '(b) Second.',
      '(c) Third.',
      '(d) Fourth.',
    ]);
    expect(checkRubricPartLabelsQuality('biology', [question])).toEqual([
      expect.objectContaining({
        rule: 'rubric-part-labels',
        questionId: 'biology-1.1-q09',
        message: expect.stringContaining('(d)'),
      }),
    ]);
  });

  it('treats a nested label like (b)(i) as part b', () => {
    // psychology-3.8-q10: the stem nests sub-parts under part (b).
    const question = frq(
      'psychology-3.8-q10',
      'x. (a) One. (b)(i) Two. (b)(ii) Three. (c) Four.',
      ['(a) First.', '(b) Second.', '(b)(ii) Third.', '(c) Fourth.'],
    );
    expect(checkRubricPartLabelsQuality('psychology', [question])).toEqual([]);
  });

  it('leaves items alone when the stem carries no part labels', () => {
    const question = frq('freeform', 'Explain the process in words.', [
      '(a) Whatever.',
      '(z) Not even a valid label.',
    ]);
    expect(checkRubricPartLabelsQuality('psychology', [question])).toEqual([]);
  });

  it('ignores MCQs entirely', () => {
    const mcq: Extract<Question, { kind: 'mcq' }> = {
      id: 'x',
      topicId: '1.1',
      kind: 'mcq',
      stem: '(a) not a part',
      difficulty: 2,
      source: 'generated',
      answer: 'A',
      options: [{ key: 'A', text: 'a', rationale: 'Correct: a.' }],
    };
    const stimuli: Stimulus[] = [];
    expect(checkRubricPartLabelsQuality('physics-1', [mcq])).toEqual([]);
    expect(stimuli).toEqual([]);
  });
});
