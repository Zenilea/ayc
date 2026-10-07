import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkMathCommandQuality,
  checkMathPercentQuality,
  checkOptionDuplicateQuality,
  checkRepeatedPhraseQuality,
  findRepeatedPhrase,
} from '../src/item-text-defect-rules.js';
import type { Question } from '../src/schema.js';

type Rule =
  | 'option-duplicate'
  | 'repeated-phrase'
  | 'math-percent'
  | 'math-mangled-command';
type Fixtures = {
  positive: Record<Rule, Question[]>;
  negative: Record<Rule, Question[]>;
};

// Items copied verbatim from real bank text: positives from the round 12
// branches that carried the defect, negatives from clean items on this branch.
const fixtures = JSON.parse(
  readFileSync(
    new URL('./fixtures/item-text-defects.json', import.meta.url),
    'utf8',
  ),
) as Fixtures;

const checks: Record<
  Rule,
  (questions: Question[]) => { questionId?: string }[]
> = {
  'option-duplicate': (q) => checkOptionDuplicateQuality('c', q),
  'repeated-phrase': (q) => checkRepeatedPhraseQuality('c', q, []),
  'math-percent': (q) => checkMathPercentQuality('c', q, []),
  'math-mangled-command': (q) => checkMathCommandQuality('c', q, []),
};

describe.each(Object.keys(checks) as Rule[])('%s', (rule) => {
  it.each(fixtures.positive[rule].map((q) => [q.id, q] as const))(
    'flags real defect %s',
    (id, question) => {
      expect(checks[rule]([question]).map((f) => f.questionId)).toEqual([id]);
    },
  );
  it.each(fixtures.negative[rule].map((q) => [q.id, q] as const))(
    'accepts clean item %s',
    (_id, question) => {
      expect(checks[rule]([question])).toEqual([]);
    },
  );
});

describe('item text defect details', () => {
  it('reports the repeated phrase and the unknown command', () => {
    const [phrase] = fixtures.positive['repeated-phrase'];
    expect(
      checkRepeatedPhraseQuality('c', phrase ? [phrase] : [], [])[0]?.message,
    ).toContain('"the derivative is"');
    const [mangled] = fixtures.positive['math-mangled-command'];
    expect(
      checkMathCommandQuality('c', mangled ? [mangled] : [], [])[0]?.message,
    ).toContain('\\approxpprox');
  });

  it('treats case, spacing and math boundaries as the rules specify', () => {
    expect(findRepeatedPhrase('See the  Graph the graph now')).toBe(
      'the graph',
    );
    expect(
      findRepeatedPhrase('Use $a$ the graph $b$ the graph'),
    ).toBeUndefined();
    expect(findRepeatedPhrase('Not quite. Not quite.')).toBeUndefined();
    expect(findRepeatedPhrase('very very large')).toBeUndefined();
  });
});
