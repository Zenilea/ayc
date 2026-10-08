import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkMcqItemQuality } from '../src/mcq-item-rules.js';
import { checkSlotIntentQuality } from '../src/slot-intent-rules.js';
import { checkStimulusTableCoherence } from '../src/stimulus-table-coherence-rules.js';
import { checkScoringNoteIntegrity } from '../src/scoring-note-integrity-rules.js';
import { checkMathMarkup } from '../src/math-markup-rules.js';

function mcq(
  id: string,
  stem: string,
  optionTexts: string[],
  rationales?: string[],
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
    options: optionTexts.map((text, index) => ({
      key: String.fromCharCode(65 + index),
      text,
      rationale:
        rationales?.[index] ??
        `Not quite: Option ${index} does not fit the evidence.`,
    })),
    answer: 'A',
  };
}

describe('round 8 content quality rules', () => {
  it('finds a stem and key intent reused across more than four stimulus sets', () => {
    const reused = Array.from({ length: 5 }, (_, index) =>
      mcq(
        `intent-${index}`,
        `The measured response rose with added material, then leveled off. Which explanation fits?`,
        [
          'The reaction continues until another required resource becomes limiting.',
          'The response becomes independent of all reactants.',
          'The material changes into a different substance.',
          'The measurement is unrelated to reaction rate.',
        ],
        undefined,
        `biology-s${index + 1}`,
      ),
    );
    const finding = checkSlotIntentQuality('biology', reused, []).find(
      (entry) => entry.rule === 'slot-intent',
    );
    expect(finding?.stimulusIds).toHaveLength(5);
    expect(finding?.questionIds).toHaveLength(5);

    const fourSets = reused.slice(0, 4);
    expect(
      checkSlotIntentQuality('biology', fourSets, []).some(
        (entry) => entry.rule === 'slot-intent',
      ),
    ).toBe(false);
  });

  it('keeps distinct questions and unrelated response intents separate', () => {
    const questions = [
      mcq(
        'distinct-a',
        'Which treatment changed the cell volume?',
        [
          'The low-salt solution caused water to enter the cells.',
          'The high-salt solution caused water to leave the cells.',
        ],
        undefined,
        'biology-s1',
      ),
      mcq(
        'distinct-b',
        'Which result supports enzyme saturation?',
        [
          'Substrate increase stopped changing the measured reaction rate.',
          'The enzyme disappeared from every reaction tube.',
        ],
        undefined,
        'biology-s2',
      ),
      mcq(
        'distinct-c',
        'Which observation identifies a control group?',
        [
          'The group did not receive the tested signal molecule.',
          'The group received the highest signal concentration.',
        ],
        undefined,
        'biology-s3',
      ),
      mcq(
        'distinct-d',
        'Which feature would support active transport?',
        [
          'Movement occurs against a concentration gradient using energy.',
          'Particles move down a gradient without a membrane protein.',
        ],
        undefined,
        'biology-s4',
      ),
      mcq(
        'distinct-e',
        'Which measurement best estimates cell size?',
        [
          'The average volume recorded from several cells.',
          'The color of the solution under room lighting.',
        ],
        undefined,
        'biology-s5',
      ),
    ];
    expect(checkSlotIntentQuality('biology', questions, [])).toHaveLength(0);
  });

  it('flags prose catalogs of separate setups, not shared-variable tables', () => {
    const grabBag: Stimulus = {
      id: 'physics-1-s91',
      title: 'Lab records',
      body: [
        '| Measurement | Recorded setup |',
        '| --- | --- |',
        '| Frame test | A rider throws a ball from a moving train. |',
        '| Energy test | A block has a measured kinetic energy of 40 joules. |',
        '| Mass test | A cart is replaced by one with twice the mass. |',
      ].join('\n'),
    };
    const coherent: Stimulus = {
      id: 'physics-1-s92',
      title: 'Cart positions',
      body: [
        '| Time (s) | Position (m) |',
        '| ---: | ---: |',
        '| 0 | 0 |',
        '| 1 | 2 |',
        '| 2 | 4 |',
      ].join('\n'),
    };
    expect(checkStimulusTableCoherence('physics-1', [grabBag])).toHaveLength(1);
    expect(checkStimulusTableCoherence('physics-1', [coherent])).toHaveLength(
      0,
    );
  });

  it('finds near-duplicate choices and repeated rationales inside one item', () => {
    const repeated = mcq(
      'biology-6.2-q04',
      'Which protein joins DNA fragments during replication?',
      [
        'Helicase joins Okazaki fragments on the lagging strand.',
        'Okazaki fragments are joined by helicase on the lagging strand.',
        'Ligase joins the short DNA fragments on the lagging strand.',
        'Primase removes RNA primers from newly made DNA.',
      ],
      [
        'Correct: Ligase seals adjacent DNA fragments after primer removal.',
        'Not quite: Ligase seals adjacent DNA fragments after primer removal.',
        'Not quite: Primase lays down RNA primers before extension.',
        'Not quite: Helicase separates the DNA strands at the fork.',
      ],
    );
    const findings = checkMcqItemQuality('biology', [repeated]);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: 'near-duplicate-option',
          message: expect.stringContaining('A and B'),
        }),
        expect.objectContaining({
          rule: 'duplicate-rationale-in-item',
          message: expect.stringContaining('A and B'),
        }),
      ]),
    );
    expect(
      findings.find((entry) => entry.rule === 'near-duplicate-option')
        ?.advisory,
    ).toBe(false);
  });

  it('keeps parallel value and direction choices out of near-duplicate review', () => {
    const examples = [
      mcq('calc-parallel', 'Which claim is correct?', [
        'The limit is 5; the value is 9; the function is discontinuous.',
        'The limit is 4; the value is 9; the function is discontinuous.',
      ]),
      mcq('physics-parallel', 'Which velocity is correct?', [
        'The object moves at 7.0 m/s upstream.',
        'The object moves at 3.0 m/s downstream.',
      ]),
      mcq('biology-parallel', 'Which statement describes peptide bonds?', [
        'Water is used to hydrolyze peptide bonds.',
        'Water is released to form new peptide bonds.',
      ]),
    ];
    for (const question of examples) {
      expect(
        checkMcqItemQuality('biology', [question]).filter(
          (entry) => entry.rule === 'near-duplicate-option',
        ),
      ).toHaveLength(0);
    }
  });

  it('does not call direction-only alternatives near duplicates', () => {
    const question = mcq(
      'biology-direction',
      'What happens to water movement when external solute concentration rises?',
      [
        'Water movement into the cell increases as external solute rises.',
        'Water movement into the cell decreases as external solute rises.',
        'The membrane stops allowing all water movement.',
        'Solute leaves the cell without crossing its membrane.',
      ],
    );
    expect(
      checkMcqItemQuality('biology', [question]).filter(
        (entry) => entry.rule === 'near-duplicate-option',
      ),
    ).toHaveLength(0);

    const velocityChoices = mcq(
      'physics-direction',
      'What is the velocity sum for the two carts?',
      [
        'The net velocity is +2 m/s toward the east.',
        'The net velocity is -2 m/s toward the west.',
        'The carts have equal speeds in the same direction.',
        'The carts stop because their velocities cancel.',
      ],
    );
    expect(
      checkMcqItemQuality('physics-1', [velocityChoices]).filter(
        (entry) => entry.rule === 'near-duplicate-option',
      ),
    ).toHaveLength(0);
  });

  it('does not call alternatives that differ only in numeric measurements duplicates', () => {
    const question = mcq(
      'physics-numeric-alternatives',
      'Which measurement describes the cart pair?',
      ['The pair moves at 4 m/s and 4 m/s.', 'The pair moves at 4 m/s and 0.'],
    );
    expect(checkMcqItemQuality('physics-1', [question])).toHaveLength(0);
  });

  it('lists punctuation-close acceptable and unacceptable notes for review', () => {
    const question: Question = {
      id: 'physics-1-2.5-q14',
      topicId: '2.5',
      kind: 'frq',
      stem: 'Describe the change in momentum during the collision.',
      difficulty: 2,
      source: 'generated',
      frqType: 'mathematical-routines',
      rubric: [
        {
          points: 1,
          criterion: 'States the system momentum is conserved.',
          scoringNotes: {
            acceptable: [
              'The total momentum before impact equals the total momentum after impact.',
            ],
            unacceptable: [
              'The total momentum before impact equals, the total momentum after impact.',
            ],
          },
        },
      ],
    };
    const candidate = checkScoringNoteIntegrity('physics-1', [question]).find(
      (entry) => entry.rule === 'unacceptable-close-to-acceptable',
    );
    expect(candidate?.advisory).toBe(false);
  });

  it('compares math-heavy notes after punctuation changes', () => {
    const question: Question = {
      id: 'physics-1-math-note',
      topicId: '2.5',
      kind: 'frq',
      stem: 'Derive the speed and displacement after time t.',
      difficulty: 2,
      source: 'generated',
      frqType: 'mathematical-routines',
      rubric: [
        {
          points: 1,
          criterion: 'Gives symbolic expressions for speed and displacement.',
          scoringNotes: {
            acceptable: ['$v(t)=v_0+at$ and $\\Delta x=v_0t+\\frac12at^2$.'],
            unacceptable: ['$v(t)=v_0+at$, $\\Delta x=v_0t+\\frac12at^2$.'],
          },
        },
      ],
    };
    expect(
      checkScoringNoteIntegrity('physics-1', [question]).some(
        (entry) => entry.rule === 'unacceptable-close-to-acceptable',
      ),
    ).toBe(true);
  });

  it('accepts a distinct explanation of an incorrect conservation claim', () => {
    const question: Question = {
      id: 'physics-1-note-negative',
      topicId: '2.5',
      kind: 'frq',
      stem: 'Describe the change in momentum during the collision.',
      difficulty: 2,
      source: 'generated',
      frqType: 'mathematical-routines',
      rubric: [
        {
          points: 1,
          criterion: 'States the system momentum is conserved.',
          scoringNotes: {
            acceptable: [
              'The combined momentum is unchanged from before to after impact.',
            ],
            unacceptable: [
              'Momentum is conserved because the collision lasts only briefly.',
            ],
          },
        },
      ],
    };
    expect(
      checkScoringNoteIntegrity('physics-1', [question]).some(
        (entry) => entry.rule === 'unacceptable-close-to-acceptable',
      ),
    ).toBe(false);
  });

  it('exempts swapped and direction-reversed scoring notes', () => {
    const question: Question = {
      id: 'physics-1-note-reversal',
      topicId: '2.5',
      kind: 'frq',
      stem: 'Describe the change in momentum during the collision.',
      difficulty: 2,
      source: 'generated',
      frqType: 'mathematical-routines',
      rubric: [
        {
          points: 1,
          criterion: 'States the momentum relationship.',
          scoringNotes: {
            acceptable: ['The object moves east before the collision.'],
            unacceptable: ['Before the collision, the object moves east.'],
          },
        },
        {
          points: 1,
          criterion: 'States the momentum relationship.',
          scoringNotes: {
            acceptable: ['The momentum increases as the speed rises.'],
            unacceptable: ['The momentum decreases as the speed falls.'],
          },
        },
      ],
    };
    expect(
      checkScoringNoteIntegrity('physics-1', [question]).filter(
        (entry) => entry.rule === 'unacceptable-close-to-acceptable',
      ),
    ).toHaveLength(0);
  });

  it('finds naked math functions and ignores escaped commands or prose substrings', () => {
    const broken = mcq('calculus-bc-6.8-q02', 'Evaluate $-sin$ x+C.', [
      '$\\sin x$',
      '$\\ln x$',
      '$\\lim_{x\\to 0} x$',
      'The signal is received using the sensor.',
    ]);
    const clean = mcq('calculus-clean-math', 'Evaluate $\\sin x$.', [
      '$\\cos x$',
      '$\\tan x$',
      '$\\lim_{x\\to 0} x$',
      '$using + signal$',
    ]);
    expect(
      checkMathMarkup('calculus-bc', [broken]).map((item) => item.questionId),
    ).toEqual(['calculus-bc-6.8-q02']);
    expect(checkMathMarkup('calculus-bc', [clean])).toHaveLength(0);

    const rubricMath: Question = {
      id: 'calculus-rubric-math',
      topicId: '1.1',
      kind: 'frq',
      stem: 'Evaluate the expression.',
      difficulty: 2,
      source: 'generated',
      frqType: 'no-calculator',
      rubric: [
        {
          points: 1,
          criterion: 'Uses $sin x$ in the derivative.',
          scoringNotes: {
            acceptable: ['Writes $\\sin x$.'],
            unacceptable: ['Writes $cos x$.'],
          },
        },
      ],
    };
    expect(checkMathMarkup('calculus-bc', [rubricMath])).toEqual([
      expect.objectContaining({
        rule: 'math-markup',
        questionId: 'calculus-rubric-math',
      }),
    ]);
  });
});
