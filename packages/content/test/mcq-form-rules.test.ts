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
  it('requires a clause for explanation options regardless of capitalization', () => {
    const explanation = fixtureQuestion({
      // Stem and choices copied from biology-1.2-q05.
      id: 'biology-1.2-q05',
      stem: 'Under adequate phosphate, mean protein nitrogen changed between two measured ammonium levels. What mean would linear interpolation predict at the midpoint ammonium concentration?',
      options: ['4.1 mg', '2.65 mg', '1.2 mg', '5.55 mg'],
    });
    expect(checkMcqFormQuality('biology', [explanation])).toEqual([
      expect.objectContaining({ rule: 'mcq-option-form' }),
    ]);
    const mixed = fixtureQuestion({
      id: 'biology-1.2-q05-mixed',
      stem: 'What mean would linear interpolation predict at the midpoint ammonium concentration?',
      options: [
        'The predicted mean is 4.1 mg.',
        'The predicted mean is 2.65 mg.',
        'The predicted mean is 1.2 mg.',
        '5.55 mg',
      ],
    });
    expect(checkMcqFormQuality('biology', [mixed])).toEqual([
      expect.objectContaining({ rule: 'mcq-option-form' }),
    ]);

    const termList = fixtureQuestion({
      // Real term-list question: psychology-2.6-q05.
      id: 'psychology-2.6-q05',
      stem: 'Which memory effect helps explain why Jack recalls sad experiences while feeling sad?',
      options: [
        'Mood-congruent memory.',
        'Context-dependent memory.',
        'The serial position effect.',
        'Infantile amnesia.',
      ],
    });
    expect(checkMcqFormQuality('biology', [termList])).toEqual([]);
  });

  it('catches an incomplete sentence-completion stem', () => {
    expect(
      checkMcqFormQuality('calculus-bc', [
        question(fixtures.existing.calculus),
      ]),
    ).toHaveLength(1);
  });

  it('accepts corrected Biology item and still requires a question mark', () => {
    expect(
      checkMcqFormQuality('biology', [
        question(fixtures.existing.biology, true),
      ]),
    ).toHaveLength(0);
    expect(
      checkMcqFormQuality('calculus-bc', [
        question(fixtures.existing.calculus, true),
      ]),
    ).toEqual([expect.objectContaining({ rule: 'mcq-stem-form' })]);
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

  it('accepts a complete question after an earlier decimal sentence', () => {
    const question = fixtureQuestion(fixtures.telegraphicDecimal);
    expect(checkMcqFormQuality('biology', [question])).toEqual([]);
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

  it('rejects real imperative closings and accepts the real biology question', () => {
    // Stems copied from calculus-bc-9.9-q01, 9.6-q03, and 1.13-q08.
    const imperatives = [
      'On $0\\le theta\\le \\pi/2,$ outer radius 2 and inner radius 1 bound a region. Find area.',
      'A particle has velocity $\\mathbf v(t)=\\langle2t,3\\rangle$ from t=0 to 2. Find displacement.',
      'For $x<3$, $p(x)=x^2-1$; at $x=3$ set $p(3)=k$; for $x>3$, $p(x)=2x+2$. Choose $k$ for continuity.',
    ];
    const failures = imperatives.map((stem, index) =>
      fixtureQuestion({
        id: `imperative-${index}`,
        stem,
        options: ['5', '7'],
      }),
    );
    failures.push(
      fixtureQuestion({
        id: 'embedded-interrogative',
        stem: 'The report quotes what researchers observed?',
        options: ['5', '7'],
      }),
    );
    expect(
      checkMcqFormQuality('calculus-bc', failures).filter(
        (finding) => finding.rule === 'mcq-stem-form',
      ),
    ).toHaveLength(4);

    // This real five-word question is complete: "What" opens it, "links" is finite.
    const biologyQuestion = fixtureQuestion({
      id: 'biology-8.4-q08',
      stem: 'Crowding increases competition for food and lowers reproduction. What links density to growth?',
      options: [
        'Higher density increases competition for a limited resource, reducing growth.',
        'Population growth creates additional food as crowding increases.',
      ],
    });
    expect(checkMcqFormQuality('biology', [biologyQuestion])).toEqual([]);

    // A fronted preposition can introduce an interrogative: calculus-bc-1.12-q01.
    const prepositionalQuestion = fixtureQuestion({
      id: 'calculus-bc-1.12-q01',
      stem: 'On what interval is the polynomial $p(x)=x^3-2x$ continuous?',
      options: ['All real numbers', 'Only positive inputs'],
    });
    expect(checkMcqFormQuality('calculus-bc', [prepositionalQuestion])).toEqual(
      [],
    );

    // An auxiliary is itself finite: calculus-bc-1.3-q04.
    const auxiliaryQuestion = fixtureQuestion({
      id: 'calculus-bc-1.3-q04',
      stem: 'A graph oscillates repeatedly between $y=7$ and $y=8$ near $x=5$. Does the graph approach a single limit there?',
      options: ['Yes', 'No'],
    });
    expect(checkMcqFormQuality('calculus-bc', [auxiliaryQuestion])).toEqual([]);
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
