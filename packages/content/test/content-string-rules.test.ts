import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkMathLostBackslashQuality } from '../src/math-lost-backslash-rules.js';
import { checkStringWhitespaceQuality } from '../src/string-whitespace-rules.js';
import { QuestionSchema, type Question, type Stimulus } from '../src/schema.js';

type DefectFixture = {
  whitespaceQuestion: Question;
  brokenMathQuestion: Question;
  fixedMathQuestion: Question;
};

const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/content-string-defects.json', import.meta.url),
    'utf8',
  ),
) as DefectFixture;

function parseQuestion(question: Question): Question {
  return QuestionSchema.parse(question);
}

function withFirstRationale(question: Question, rationale: string): Question {
  const parsed = parseQuestion(question);
  if (parsed.kind !== 'mcq') throw new Error('Fixture must be an MCQ');
  return {
    ...parsed,
    options: parsed.options.map((option, index) =>
      index === 0 ? { ...option, rationale } : option,
    ),
  };
}

describe('content string rules', () => {
  it('finds and clears the real Physics 1 trailing space', () => {
    const question = parseQuestion(fixture.whitespaceQuestion);
    const findings = checkStringWhitespaceQuality('physics-1', [question], []);

    expect(findings).toEqual([
      expect.objectContaining({
        rule: 'string-whitespace',
        questionId: 'physics-1-3.4-q06',
        message: expect.stringContaining('options[2].rationale'),
      }),
    ]);

    const fixed = structuredClone(question);
    if (fixed.kind !== 'mcq') throw new Error('Fixture must be an MCQ');
    const option = fixed.options[2];
    if (!option) throw new Error('Expected option C in the fixture');
    option.rationale = option.rationale.trim();
    expect(checkStringWhitespaceQuality('physics-1', [fixed], [])).toEqual([]);
  });

  it('rejects tab, form-feed, and backspace in stimulus strings', () => {
    const stimulus: Stimulus = {
      id: 'physics-1-s99',
      title: ' Padded title ',
      body: 'tab\there, form-feed\fhere, and backspace\bhere',
    };
    const findings = checkStringWhitespaceQuality('physics-1', [], [stimulus]);

    expect(findings).toHaveLength(2);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: 'string-whitespace',
          stimulusIds: ['physics-1-s99'],
          message: expect.stringContaining('field title'),
        }),
        expect.objectContaining({
          rule: 'string-whitespace',
          stimulusIds: ['physics-1-s99'],
          message: expect.stringContaining('forbidden controls'),
        }),
      ]),
    );
  });

  it('checks every raw file string, including schema-unknown fields', () => {
    const findings = checkStringWhitespaceQuality('biology', [], [], {
      questions: [{ id: 'biology-raw-q01', extension: ' extra ' }],
      stimuli: [],
    });

    expect(findings).toEqual([
      expect.objectContaining({
        rule: 'string-whitespace',
        questionId: 'biology-raw-q01',
        message: expect.stringContaining('field extension'),
      }),
    ]);
  });

  it('does not scan prose outside math segments for TeX-like groups', () => {
    const question = withFirstRationale(
      fixture.fixedMathQuestion,
      'Correct: the label ext{ means nothing here.',
    );
    expect(
      checkMathLostBackslashQuality('calculus-bc', [question], []),
    ).toEqual([]);
  });

  it('finds the copied Calculus BC lost-backslash defect and accepts its fix', () => {
    const broken = parseQuestion(fixture.brokenMathQuestion);
    const fixed = parseQuestion(fixture.fixedMathQuestion);
    const findings = checkMathLostBackslashQuality('calculus-bc', [broken], []);

    expect(findings).toEqual([
      expect.objectContaining({
        rule: 'math-lost-backslash',
        questionId: 'calculus-bc-4.2-q02',
        message: expect.stringContaining('ext{'),
      }),
    ]);
    expect(checkMathLostBackslashQuality('calculus-bc', [fixed], [])).toEqual(
      [],
    );
  });

  it('accepts TeX commands, subscripts, and powers in math segments', () => {
    const question = withFirstRationale(
      fixture.fixedMathQuestion,
      'Correct: $\\text{value}=\\frac{\\sqrt{x}}{\\mathrm{m}}+f_{n}+x^{2}$ and $$\\mathrm{m/s}^2$$.',
    );
    expect(
      checkMathLostBackslashQuality('calculus-bc', [question], []),
    ).toEqual([]);
  });
});
