import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkStructuralContentQuality } from '../src/structural-content-rules.js';

function mcq(
  id: string,
  stem: string,
  options: { text: string; rationale: string }[],
  stimulusId?: string,
): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 2,
    source: 'generated',
    stimulusId,
    options: options.map((option, index) => ({
      key: String.fromCharCode(65 + index),
      ...option,
    })),
    answer: 'A',
  };
}

function hasRule(
  rule: string,
  questions: Question[],
  stimuli: Stimulus[] = [],
  course = 'calculus-bc',
): boolean {
  return checkStructuralContentQuality(course, questions, stimuli).some(
    (finding) => finding.rule === rule,
  );
}

describe('structural content quality', () => {
  it('catches malformed parenthesized TeX exponents and accepts braced ones', () => {
    // Copied from calculus-bc-7.2-q07, option C.
    const malformed = mcq('bad-tex', 'Which family solves the equation?', [
      { text: '$Ce^x-2$', rationale: 'Correct: The family satisfies it.' },
      {
        text: '$Ce^(-x)-2$',
        rationale: 'Not quite: The exponent has the wrong sign.',
      },
    ]);
    const corrected = mcq('good-tex', 'Which family solves the equation?', [
      { text: '$Ce^x-2$', rationale: 'Correct: The family satisfies it.' },
      {
        text: '$Ce^{-x}-2$',
        rationale: 'Not quite: The exponent has the wrong sign.',
      },
    ]);
    const outsideMath = mcq('outside-tex', 'What is the value of x^2?', [
      { text: '$x^2$', rationale: 'Correct: This is the stated expression.' },
      { text: '$x^{-2}$', rationale: 'Not quite: This changes the exponent.' },
    ]);
    expect(hasRule('tex-paren-script', [malformed])).toBe(true);
    expect(hasRule('tex-paren-script', [outsideMath])).toBe(true);
    expect(hasRule('tex-paren-script', [corrected])).toBe(false);
  });

  it('finds a stale person reference and accepts a referent in the stem', () => {
    // Rationale language copied from psychology-2.7-q07.
    const stale = mcq(
      'stale-reference',
      'Which memory error occurs when someone recalls a fact but confuses its source?',
      [
        {
          text: 'Encoding failure',
          rationale:
            'Not quite: She remembers the fact but has lost its source.',
        },
        {
          text: 'Source amnesia',
          rationale: 'Correct: The person forgets where the fact was learned.',
        },
      ],
    );
    const contextual = mcq(
      'contextual-reference',
      'A woman says she recalls a fact but confuses its source. Which memory error is shown?',
      [
        {
          text: 'Encoding failure',
          rationale: 'Not quite: She remembers the fact.',
        },
        {
          text: 'Source amnesia',
          rationale: 'Correct: She forgets its source.',
        },
      ],
    );
    expect(hasRule('stale-referent', [stale], [], 'psychology')).toBe(true);
    expect(hasRule('stale-referent', [contextual], [], 'psychology')).toBe(
      false,
    );
    const namedReferent = mcq(
      'named-referent',
      'The adult, Ken, recalls the event but confuses its source. Which memory error is shown?',
      [
        {
          text: 'Encoding failure',
          rationale: 'Not quite: He recalls the event.',
        },
        {
          text: 'Source amnesia',
          rationale: 'Correct: He cannot recall the source.',
        },
      ],
    );
    expect(hasRule('stale-referent', [namedReferent], [], 'psychology')).toBe(
      false,
    );
    const generalPerson = mcq(
      'general-person',
      'Which process allows recall to improve with practice?',
      [
        {
          text: 'Retrieval practice',
          rationale: 'Correct: The person actively recalls information.',
        },
        {
          text: 'Recognition',
          rationale: 'Not quite: This relies on seeing the information again.',
        },
      ],
    );
    expect(hasRule('stale-referent', [generalPerson], [], 'psychology')).toBe(
      false,
    );

    const pronounCase = mcq(
      'pronoun-case',
      'A woman says she recalls the event. Which memory process is shown?',
      [
        { text: 'Recall', rationale: 'Not quite: Her memory is inaccurate.' },
        {
          text: 'Recognition',
          rationale: 'Correct: She identifies the event.',
        },
      ],
    );
    expect(hasRule('stale-referent', [pronounCase], [], 'psychology')).toBe(
      false,
    );

    // Stale role phrase copied from psychology-4.4-q05.
    const staleRole = mcq(
      'stale-role',
      'When asked about an argument, a parent denies it. Which defense mechanism is shown?',
      [
        {
          text: 'Projection',
          rationale:
            'Not quite: The mother assigns her feelings to someone else.',
        },
        {
          text: 'Denial',
          rationale: 'Correct: The parent refuses to accept the event.',
        },
      ],
    );
    expect(hasRule('stale-referent', [staleRole], [], 'psychology')).toBe(true);

    const pluralPossessiveRole = mcq(
      'plural-role',
      'A box moves west. Which force direction is correct?',
      [
        {
          text: 'West',
          rationale: 'Not quite: The skateboarders’ direction is irrelevant.',
        },
        { text: 'East', rationale: 'Correct: The net force points east.' },
      ],
    );
    expect(
      hasRule('stale-referent', [pluralPossessiveRole], [], 'physics-1'),
    ).toBe(true);

    const technicalCompounds = mcq(
      'biology-5.1-q03',
      'At the end of meiosis I, each product contains duplicated chromosomes. What separates in meiosis II?',
      [
        {
          text: 'Meiosis II separation',
          rationale: 'Correct: Meiosis II separates sister chromatids.',
        },
        {
          text: 'Meiosis I separation',
          rationale: 'Not quite: Homologs separated during meiosis I.',
        },
      ],
    );
    expect(hasRule('stale-referent', [technicalCompounds], [], 'biology')).toBe(
      false,
    );

    const parentCell = mcq(
      'biology-6.1-q10',
      'How does DNA preserve hereditary information across generations?',
      [
        {
          text: 'Complementary base pairing',
          rationale: 'Correct: Parent cells copy DNA before division.',
        },
        {
          text: 'Membrane transport',
          rationale: 'Not quite: This moves substances across membranes.',
        },
      ],
    );
    expect(hasRule('stale-referent', [parentCell], [], 'biology')).toBe(false);
  });

  it('catches four repeated closing sentences and accepts distinct endings', () => {
    // Stems copied from calculus-bc-2.3-q15/q16, 5.3-q11, and 5.9-q14.
    const stems = [
      'For $L(x)=18e^{-0.2x}+2\\sin(x^2)$, use a graphing calculator to estimate $L\\prime(1.2)$. Round to the nearest thousandth.',
      'For $R(x)=4e^{-0.3x}+\\sin(x^2)$, use a graphing calculator to estimate $R\\prime(0.6)$. Round to the nearest thousandth.',
      'For the response model, find the input in $[0,0.5]$ where the slope is $0.25$. Round to the nearest thousandth.',
      'For $f(x)=6+0.4e^{-x}\\sin(x^2)$, use a graphing calculator to estimate $f\\prime\\prime(1)$ and identify concavity. Round to the nearest thousandth.',
    ];
    const repeated = stems.map((stem, index) =>
      mcq(`repeat-${index}`, stem, [
        {
          text: '0.125',
          rationale: 'Correct: This is the requested estimate.',
        },
        {
          text: '0.25',
          rationale: 'Not quite: This does not match the estimate.',
        },
      ]),
    );
    const distinct = repeated.map((question, index) => ({
      ...question,
      stem: `${question.stem.slice(0, question.stem.lastIndexOf('.'))}. Use ${index + 1} significant figures.`,
    }));
    expect(hasRule('closing-repeat', repeated)).toBe(true);
    expect(hasRule('closing-repeat', distinct)).toBe(false);
  });

  it('rejects throwaway unacceptable notes and accepts substantive notes', () => {
    // The unacceptable note is copied from calculus-bc-9.2-q10, criterion (c).
    const shortNote: Question = {
      id: 'short-note',
      topicId: '9.2',
      kind: 'frq',
      stem: '(a) Find a slope. (b) Find a derivative.',
      difficulty: 3,
      source: 'generated',
      rubric: [
        {
          points: 1,
          criterion: 'Find the slope.',
          scoringNotes: {
            acceptable: [
              'The calculation correctly applies the requested relationship.',
            ],
            unacceptable: ['$t=2$.'],
          },
        },
      ],
    };
    const usefulNote: Question = {
      ...shortNote,
      id: 'useful-note',
      rubric: [
        {
          ...shortNote.rubric[0]!,
          scoringNotes: {
            acceptable: [
              'The calculation correctly applies the requested relationship.',
            ],
            unacceptable: ['$t=2$ when the particle reaches the boundary.'],
          },
        },
      ],
    };
    expect(hasRule('note-substance', [shortNote])).toBe(true);
    expect(hasRule('note-substance', [usefulNote])).toBe(false);
  });

  it('splits typed rubric points into small criteria', () => {
    // First criterion copied from physics-1-2.2-q09.
    const physicsCriterion: Question = {
      id: 'lumped-physics',
      topicId: '2.2',
      kind: 'frq',
      frqType: 'translation-between-representations',
      stem: '(a) Draw a diagram. (b) Write equations.',
      difficulty: 3,
      source: 'generated',
      rubric: [
        {
          points: 3,
          criterion:
            '(a) Shows gravity downward, normal perpendicular outward, friction up the plane, and axes parallel/perpendicular to the ramp.',
          scoringNotes: {
            acceptable: [
              'The weight points vertically down and friction points uphill against the slide.',
            ],
            unacceptable: [
              'The normal force is drawn vertically upward and friction points down the ramp.',
            ],
          },
        },
      ],
    };
    const physicsPoint: Question = {
      ...physicsCriterion,
      id: 'single-physics-point',
      rubric: [{ ...physicsCriterion.rubric[0]!, points: 1 }],
    };
    expect(
      hasRule('lumped-criterion', [physicsCriterion], [], 'physics-1'),
    ).toBe(true);
    expect(hasRule('lumped-criterion', [physicsPoint], [], 'physics-1')).toBe(
      false,
    );
  });

  it('reports strong answer wording overlap as advisory only', () => {
    // Copied from biology-1.3-q04 and its biology-s15 stimulus.
    const question = {
      ...mcq(
        'biology-1.3-q04',
        'What broader conclusion is justified by the four tested pH conditions?',
        [
          {
            text: 'The pH 7 group began with less lactose, which reduced the glucose measured there.',
            rationale:
              'Not quite: Each tube began with the same lactose amount.',
          },
          {
            text: 'At pH 7, glucose release was greatest among the tested conditions.',
            rationale: 'Correct: The observed maximum is 5.2 µmol at pH 7.',
          },
          {
            text: 'More lactose was available at pH 7 than in the other tubes.',
            rationale:
              'Not quite: The starting lactose amount was matched across tubes.',
          },
          {
            text: 'The low reading at pH 9 proves the enzyme was irreversibly denatured.',
            rationale:
              'Not quite: One low reading cannot distinguish lasting damage.',
          },
        ],
        'biology-s15',
      ),
      answer: 'B',
    };
    const stimulus: Stimulus = {
      id: 'biology-s15',
      title: 'pH and lactase activity',
      body: 'Four independent reaction tubes were tested at each pH. Equal lactose samples received the same amount of lactase and were incubated for five minutes at 37 °C. Before glucose measurement, each sample was brought to the same pH. Values are mean glucose release and the half-width of its 95% confidence interval.\n\n| pH | Glucose released (µmol), mean ± 95% CI half-width |\n| ---: | ---: |\n| 4 | 2.0 ± 0.3 |\n| 6 | 4.8 ± 0.4 |\n| 7 | 5.2 ± 0.3 |\n| 9 | 1.1 ± 0.2 |',
    };
    const findings = checkStructuralContentQuality(
      'biology',
      [question],
      [stimulus],
    );
    expect(findings.some((finding) => finding.rule === 'giveaway')).toBe(true);
    expect(
      findings.find((finding) => finding.rule === 'giveaway')?.advisory,
    ).toBe(true);

    const unrelatedKey = mcq(
      'no-giveaway',
      'Which process changes the population over time?',
      [
        {
          text: 'Natural selection changes inherited trait frequencies.',
          rationale: 'Correct: This process changes population traits.',
        },
        {
          text: 'A cell membrane controls transport.',
          rationale: 'Not quite: This describes a cell structure.',
        },
      ],
    );
    expect(hasRule('giveaway', [unrelatedKey], [], 'biology')).toBe(false);
  });
});
