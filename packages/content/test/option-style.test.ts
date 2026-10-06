import { describe, expect, it } from 'vitest';
import { checkMultipleChoiceStyle, QuestionSchema } from '../src/schema.js';

type Option = {
  key: string;
  text: string;
  rationale: string;
};

function mcq(options: Option[], answer = 'A') {
  return QuestionSchema.parse({
    id: 'style-q1',
    topicId: '1.1',
    kind: 'mcq',
    stem: 'Choose the answer.',
    options,
    answer,
    difficulty: 1,
    source: 'generated',
  });
}

function option(key: string, text: string, rationale: string): Option {
  return { key, text, rationale };
}

describe('multiple-choice style checks', () => {
  it('accepts exact rationale prefixes and allowed starts', () => {
    const question = mcq([
      option('A', 'Correct answer.', 'Correct: This explains the answer.'),
      option('B', 'Another answer.', 'Not quite: This explains the choice.'),
      option('C', 'A formula.', 'Not quite: x=2 is a valid variable start.'),
      option(
        'D',
        'A model.',
        'Not quite: fMRI is an allowed internal capital.',
      ),
      option('E', 'A compound.', 'Not quite: pH describes acidity.'),
      option('F', 'A calculation.', 'Not quite: $x^2$ is evaluated here.'),
    ]);

    expect(checkMultipleChoiceStyle([question])).toMatchObject({
      rationalePrefixFailures: 0,
      rationaleLowercaseStarts: 0,
      mixedCapitalization: 0,
      mixedTerminalPunctuation: 0,
      findings: [],
    });
  });

  it('reports incorrect rationale prefixes and lowercase prose starts', () => {
    const question = mcq([
      option('A', 'Correct answer.', 'Not quite: This has the wrong prefix.'),
      option(
        'B',
        'Another answer.',
        'Not quite: because this starts lowercase.',
      ),
      option(
        'C',
        'Third answer.',
        'Correct: because this uses the wrong prefix.',
      ),
    ]);

    const report = checkMultipleChoiceStyle([question]);
    expect(report.rationalePrefixFailures).toBe(2);
    expect(report.rationaleLowercaseStarts).toBe(1);
    expect(report.findings.map(({ rule }) => rule)).toEqual([
      'rationale-prefix',
      'rationale-lowercase',
      'rationale-prefix',
    ]);
  });

  it('reports mixed option capitalization and terminal punctuation', () => {
    const question = mcq([
      option('A', 'Correct answer.', 'Correct: This is correct.'),
      option('B', 'another answer', 'Not quite: This is not correct.'),
    ]);

    const report = checkMultipleChoiceStyle([question]);
    expect(report.mixedCapitalization).toBe(1);
    expect(report.mixedTerminalPunctuation).toBe(1);
    expect(report.findings.map(({ rule }) => rule)).toEqual([
      'option-capitalization',
      'option-punctuation',
    ]);
  });

  it('ignores math options when checking capitalization and punctuation', () => {
    const question = mcq([
      option('A', '$x^2$.', 'Correct: This is correct.'),
      option('B', 'Another expression.', 'Not quite: This is not correct.'),
      option('C', 'A third expression.', 'Not quite: This is not correct.'),
    ]);

    const report = checkMultipleChoiceStyle([question]);
    expect(report.mixedCapitalization).toBe(0);
    expect(report.mixedTerminalPunctuation).toBe(0);
  });
});
