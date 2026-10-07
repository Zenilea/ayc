import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question } from '../src/schema.js';
import { checkMcqFormQuality } from '../src/mcq-form-rules.js';

type RegressionFixture = {
  id: string;
  stem: string;
  options: string[];
  fixedStem: string;
  fixedOptions: string[];
};

const fixtures = JSON.parse(
  readFileSync(
    new URL('./fixtures/mcq-form-regressions.json', import.meta.url),
    'utf8',
  ),
) as { biology: RegressionFixture; calculus: RegressionFixture };

function question(fixture: RegressionFixture, fixed = false): Question {
  return {
    id: fixture.id,
    topicId: '8.4',
    kind: 'mcq',
    stem: fixed ? fixture.fixedStem : fixture.stem,
    difficulty: 2,
    source: 'generated',
    options: (fixed ? fixture.fixedOptions : fixture.options).map(
      (text, index) => ({
        key: String.fromCharCode(65 + index),
        text,
        rationale: 'Not quite: The evidence does not support this choice.',
      }),
    ),
    answer: 'A',
  };
}

describe('MCQ form quality', () => {
  it('catches copied telegraphic stem and all-lowercase options', () => {
    expect(
      checkMcqFormQuality('biology', [question(fixtures.biology)]),
    ).toHaveLength(2);
  });

  it('catches an incomplete sentence-completion stem', () => {
    expect(
      checkMcqFormQuality('calculus-bc', [question(fixtures.calculus)]),
    ).toHaveLength(1);
  });

  it('accepts corrected real-item fixtures and math-only options', () => {
    expect(
      checkMcqFormQuality('biology', [question(fixtures.biology, true)]),
    ).toHaveLength(0);
    expect(
      checkMcqFormQuality('calculus-bc', [question(fixtures.calculus, true)]),
    ).toHaveLength(0);
  });
});
