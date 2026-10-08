import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkMathLostBackslashQuality } from '../src/math-lost-backslash-rules.js';
import { checkStringWhitespaceQuality } from '../src/string-whitespace-rules.js';
import { QuestionSchema, type Question, type Stimulus } from '../src/schema.js';

type DefectFixture = {
  whitespaceQuestion: Question;
  brokenMathQuestion: Question;
  fixedMathQuestion: Question;
  lostEscapeQuestions: Question[];
  controlCharacterQuestion: Question;
  normalMultiParagraphFrq: { id: string; kind: string; prompt: string };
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

  it('rejects control characters other than line breaks in stimulus strings', () => {
    const stimulus: Stimulus = {
      id: 'physics-1-s99',
      title: ' Padded title ',
      body: `controls ${Array.from({ length: 32 }, (_, code) =>
        code === 10 ? '' : String.fromCharCode(code),
      ).join('')} end`,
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

  it('rejects an interior double space, the fingerprint of a deleted math segment', () => {
    // Real damage from physics-1 round 12: an inline math span was removed from
    // the middle of a sentence, leaving "Multiplying  by g as well".
    const question = parseQuestion(fixture.whitespaceQuestion);
    if (question.kind !== 'mcq') throw new Error('Fixture must be an MCQ');
    const damaged = structuredClone(question);
    // clear the fixture's own trailing-space defect so only the injected one remains
    for (const entry of damaged.options)
      entry.rationale = entry.rationale.trim();
    const option = damaged.options[1];
    if (!option) throw new Error('Expected option B in the fixture');
    option.rationale = 'Not quite: Multiplying  $\\rho V$ by $g$ as well.';

    const findings = checkStringWhitespaceQuality('physics-1', [damaged], []);
    expect(findings).toEqual([
      expect.objectContaining({
        rule: 'string-whitespace',
        message: expect.stringContaining('interior run of two or more spaces'),
      }),
    ]);
  });

  it('allows a blank line inside a stimulus body', () => {
    const stimulus: Stimulus = {
      id: 'physics-1-s98',
      title: 'Paragraphed body',
      body: 'First paragraph.\n\nSecond paragraph.',
    };
    expect(checkStringWhitespaceQuality('physics-1', [], [stimulus])).toEqual(
      [],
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
        message: expect.stringContaining('ext'),
      }),
    ]);
    expect(checkMathLostBackslashQuality('calculus-bc', [fixed], [])).toEqual(
      [],
    );
  });

  it('finds the five real Calculus stems broken by a JSON newline escape', () => {
    const findings = checkMathLostBackslashQuality(
      'calculus-bc',
      fixture.lostEscapeQuestions,
      [],
    );

    expect(findings).toHaveLength(5);
    expect(findings.map((finding) => finding.questionId)).toEqual(
      fixture.lostEscapeQuestions.map((question) => question.id),
    );
    expect(findings.every((finding) => finding.message.includes('\\ne'))).toBe(
      true,
    );
  });

  it('names probable commands for decoded JSON escapes inside math', () => {
    const question = parseQuestion(fixture.fixedMathQuestion);
    question.stem = [
      '$a\ne$',
      '$b\neq$',
      '$c\to$',
      '$d\frac$',
      '$e\beta$',
      '$f\theta$',
      '$g\tan$',
      '$h\times$',
      '$i\rho$',
      '$j\right$',
    ].join(', ');
    const whitespace = checkStringWhitespaceQuality(
      'calculus-bc',
      [question],
      [],
    );
    const newlines = checkMathLostBackslashQuality(
      'calculus-bc',
      [question],
      [],
    );
    expect(whitespace).toHaveLength(1);
    expect(newlines).toHaveLength(2);
    const messages = [...whitespace, ...newlines]
      .map((finding) => finding.message)
      .join(' ');
    for (const command of [
      'ne',
      'neq',
      'to',
      'frac',
      'beta',
      'theta',
      'tan',
      'times',
      'rho',
      'right',
    ]) {
      expect(messages).toContain(`\\${command}`);
    }
  });

  it('reports a control character once and leaves normal paragraph breaks alone', () => {
    const brokenControl = parseQuestion(fixture.controlCharacterQuestion);
    const whitespace = checkStringWhitespaceQuality(
      'calculus-bc',
      [brokenControl],
      [],
    );
    expect(whitespace).toEqual([
      expect.objectContaining({
        questionId: 'calculus-bc-6.9-q07',
        message: expect.stringContaining('\\frac'),
      }),
    ]);
    expect(
      checkMathLostBackslashQuality('calculus-bc', [brokenControl], []),
    ).toEqual([]);

    const normalPrompt = {
      questions: [fixture.normalMultiParagraphFrq],
      stimuli: [],
    };
    expect(
      checkMathLostBackslashQuality('calculus-bc', [], [], normalPrompt),
    ).toEqual([]);
    expect(
      checkStringWhitespaceQuality('calculus-bc', [], [], normalPrompt),
    ).toEqual([]);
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
