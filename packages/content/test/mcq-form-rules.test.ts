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
) as {
  existing: { biology: RegressionFixture; calculus: RegressionFixture };
  negativeCases: { id: string; stem: string; options: string[] }[];
  telegraphicDecimal: { id: string; stem: string; options: string[] };
  mathNamedStems: { id: string; stem: string; options: string[] }[];
};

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
      checkMcqFormQuality('biology', [question(fixtures.existing.biology)]),
    ).toHaveLength(2);
  });

  it('catches an incomplete sentence-completion stem', () => {
    expect(
      checkMcqFormQuality('calculus-bc', [
        question(fixtures.existing.calculus),
      ]),
    ).toHaveLength(1);
  });

  it('accepts corrected real-item fixtures and math-only options', () => {
    expect(
      checkMcqFormQuality('biology', [
        question(fixtures.existing.biology, true),
      ]),
    ).toHaveLength(0);
    expect(
      checkMcqFormQuality('calculus-bc', [
        question(fixtures.existing.calculus, true),
      ]),
    ).toHaveLength(0);
  });

  it('does not split a question at a decimal point', () => {
    const decimal = fixtureQuestion(fixtures.negativeCases[0]!);
    expect(checkMcqFormQuality('physics-1', [decimal])).toEqual([]);
  });

  it('does not treat math, numbers, or symbols as lowercase prose starts', () => {
    const questions = fixtures.negativeCases.slice(1).map(fixtureQuestion);
    const findings = checkMcqFormQuality('physics-1', questions);

    expect(
      findings.filter((finding) => finding.rule === 'mcq-option-form'),
    ).toEqual([]);
  });

  it('still catches a short question after an earlier decimal sentence', () => {
    const question = fixtureQuestion(fixtures.telegraphicDecimal);
    expect(checkMcqFormQuality('biology', [question])).toEqual([
      expect.objectContaining({
        rule: 'mcq-stem-form',
        questionId: fixtures.telegraphicDecimal.id,
      }),
    ]);
  });

  it('accepts complete calculus questions that name their object with math', () => {
    for (const fixture of fixtures.mathNamedStems) {
      const findings = checkMcqFormQuality('calculus-bc', [
        fixtureQuestion(fixture),
      ]);
      expect(
        findings.filter((finding) => finding.rule === 'mcq-stem-form'),
        fixture.id,
      ).toEqual([]);
    }
  });
});

function fixtureQuestion(fixture: {
  id: string;
  stem: string;
  options: string[];
}): Question {
  return {
    id: fixture.id,
    topicId: '1.3',
    kind: 'mcq',
    stem: fixture.stem,
    difficulty: 2,
    source: 'generated',
    options: fixture.options.map((text, index) => ({
      key: String.fromCharCode(65 + index),
      text,
      rationale: 'Not quite: This choice does not fit the evidence.',
    })),
    answer: 'A',
  };
}
