import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkMcqReuseQuality } from '../src/mcq-reuse-rules.js';
import { checkSlotIntentQuality } from '../src/slot-intent-rules.js';

function mcq(
  id: string,
  stem: string,
  options: string[],
  stimulusId?: string,
  rationales?: string[],
  topicId = '1.1',
): Question {
  return {
    id,
    topicId,
    kind: 'mcq',
    stem,
    difficulty: 2,
    source: 'generated',
    stimulusId,
    options: options.map((text, index) => ({
      key: String.fromCharCode(65 + index),
      text,
      rationale:
        rationales?.[index] ??
        `Not quite: This explanation does not match the recorded evidence.`,
    })),
    answer: 'A',
  };
}

type HistoricalSlotFixture = {
  stimuli: Stimulus[];
  groups: {
    physicsScalarRead: Question[];
    physicsGraphSelection: Question[];
    biologyProcedureTest: Question[];
  };
};

const historicalSlotFixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/slot-intent-regression.json', import.meta.url),
    'utf8',
  ),
) as HistoricalSlotFixture;

describe('round 9 quality rules', () => {
  it('finds real Physics and Biology task slots from the historical bank', () => {
    const physicsQuestions = [
      ...historicalSlotFixture.groups.physicsScalarRead,
      ...historicalSlotFixture.groups.physicsGraphSelection,
    ];
    const physicsFindings = checkSlotIntentQuality(
      'physics-1',
      physicsQuestions,
      historicalSlotFixture.stimuli,
    );
    expect(physicsFindings).toHaveLength(2);
    expect(physicsFindings[0]?.questionIds).toEqual(
      expect.arrayContaining(
        historicalSlotFixture.groups.physicsScalarRead.map(({ id }) => id),
      ),
    );
    expect(physicsFindings[1]?.questionIds).toEqual(
      expect.arrayContaining(
        historicalSlotFixture.groups.physicsGraphSelection.map(({ id }) => id),
      ),
    );

    const biologyFindings = checkSlotIntentQuality(
      'biology',
      historicalSlotFixture.groups.biologyProcedureTest,
      historicalSlotFixture.stimuli,
    );
    expect(biologyFindings).toHaveLength(1);
    expect(biologyFindings[0]?.questionIds).toEqual(
      expect.arrayContaining(
        historicalSlotFixture.groups.biologyProcedureTest.map(({ id }) => id),
      ),
    );
  });

  it('keeps varied linked questions separate even when their stems share a frame', () => {
    const variedQuestions = [
      mcq(
        'varied-a',
        'Which measured value is greatest in the first trial?',
        [
          'The mass is greatest.',
          'The temperature is greatest.',
          'The volume is greatest.',
          'The pressure is greatest.',
        ],
        'biology-varied-1',
      ),
      mcq(
        'varied-b',
        'Which measured value is smallest in the second trial?',
        [
          'The reaction time is shortest.',
          'The rate is fastest.',
          'The final mass is highest.',
          'The color is darkest.',
        ],
        'biology-varied-2',
      ),
      mcq(
        'varied-c',
        'Which control condition should be added to the third trial?',
        [
          'A sample without the enzyme.',
          'A sample at twice the temperature.',
          'A sample with extra substrate.',
          'A sample with a different pH.',
        ],
        'biology-varied-3',
      ),
      mcq(
        'varied-d',
        'Which conclusion is supported by the fourth trial?',
        [
          'The treatment slows cell division.',
          'The treatment raises cell volume.',
          'The treatment changes cell color.',
          'The treatment removes the membrane.',
        ],
        'biology-varied-4',
      ),
      mcq(
        'varied-e',
        'Which procedure best tests the fifth prediction?',
        [
          'Repeat the assay without light.',
          'Repeat the assay with more light.',
          'Measure a different enzyme.',
          'Replace the cells with a buffer.',
        ],
        'biology-varied-5',
      ),
    ];
    const variedStimuli: Stimulus[] = variedQuestions.flatMap((question) =>
      question.stimulusId
        ? [
            {
              id: question.stimulusId,
              title: `Study ${question.stimulusId}`,
              body: 'Each independent sample was measured once under its assigned condition.',
            },
          ]
        : [],
    );
    expect(
      checkSlotIntentQuality('biology', variedQuestions, variedStimuli),
    ).toHaveLength(0);
  });

  it('groups MCQs that rephrase the same four option ideas', () => {
    const sharedIdeas = [
      'One sample may not represent everyone in the population.',
      'Random assignment makes the sample representative of the population.',
      'A larger sample from the same pool improves precision.',
      'The result applies to people who were not studied.',
    ];
    const questions = Array.from({ length: 4 }, (_, index) =>
      mcq(
        `options-${index}`,
        `Which limitation affects inference in study ${index + 1}?`,
        sharedIdeas.map((idea) =>
          idea.replace('the population', `the group ${index + 1}`),
        ),
        undefined,
        undefined,
        `${index + 1}.1`,
      ),
    );
    const findings = checkMcqReuseQuality('psychology', questions);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          rule: 'repeated-option-ideas',
          questionIds: expect.arrayContaining(['options-0', 'options-3']),
        }),
      ]),
    );
  });

  it('does not connect realistic options that share only general grammar', () => {
    const questions = [
      mcq('unrelated-a', 'How do quartz grains change during weathering?', [
        'Quartz grains fracture under repeated pressure.',
        'Feldspar dissolves in acidic groundwater.',
        'Basalt cools quickly near a volcanic vent.',
        'Mica layers split along smooth planes.',
      ]),
      mcq('unrelated-b', 'What affected recall after the study session?', [
        'Participants recalled more words after sleep.',
        'A placebo group received no active compound.',
        'Children sorted cards by color and shape.',
        'A survey sampled commuters during rush hour.',
      ]),
      mcq('unrelated-c', 'Which energy change occurs in the circuit?', [
        'A steel cart accelerates down an inclined track.',
        'The pendulum swings once per second.',
        'A transformer raises the coil voltage.',
        'A resistor dissipates electrical energy as heat.',
      ]),
      mcq('unrelated-d', 'What do ribosomes assemble during translation?', [
        'Ribosomes assemble amino acids into a chain.',
        'A membrane blocks charged ions from crossing.',
        'An enzyme lowers activation energy for reactions.',
        'A mutation replaces one nucleotide in a coding region.',
      ]),
    ];
    expect(
      checkMcqReuseQuality('biology', questions).filter(
        (finding) => finding.rule === 'repeated-option-ideas',
      ),
    ).toHaveLength(0);
  });

  it('masks stem words and requires repeated options across three topics', () => {
    const sameTopicQuestions = Array.from({ length: 4 }, (_, index) =>
      mcq(
        `same-topic-${index}`,
        `Which explanation best fits study ${index}?`,
        [
          'One sample may not represent people outside the study.',
          'Random assignment makes the sample representative of the population.',
          'A larger sample from the same pool improves precision.',
          'The result applies to people who were not studied.',
        ],
        undefined,
        undefined,
        index < 2 ? '1.1' : '1.2',
      ),
    );
    expect(
      checkMcqReuseQuality('psychology', sameTopicQuestions).filter(
        (finding) => finding.rule === 'repeated-option-ideas',
      ),
    ).toHaveLength(0);

    const maskedStemWords = Array.from({ length: 5 }, (_, index) => {
      const words = [
        'cedar amber',
        'birch cobalt',
        'maple silver',
        'willow copper',
      ];
      return mcq(
        `masked-${index}`,
        `How do genes, twins, and environment interact in study ${index}?`,
        words.map(
          (uniqueWords) => `Genes, twins, and environment: ${uniqueWords}.`,
        ),
        undefined,
        undefined,
        `${index + 1}.1`,
      );
    });
    expect(
      checkMcqReuseQuality('psychology', maskedStemWords).filter(
        (finding) => finding.rule === 'repeated-option-ideas',
      ),
    ).toHaveLength(0);

    const sharedAcrossTopics = Array.from({ length: 5 }, (_, index) =>
      mcq(
        `shared-${index}`,
        `How should researchers interpret study ${index}?`,
        [
          'One sample may not represent people outside the study.',
          'Random assignment makes the sample representative of the population.',
          'A larger sample from the same pool improves precision.',
          'The result applies to people who were not studied.',
        ],
        undefined,
        undefined,
        `${index + 1}.1`,
      ),
    );
    expect(
      checkMcqReuseQuality('psychology', sharedAcrossTopics).find(
        (finding) => finding.rule === 'repeated-option-ideas',
      )?.questionIds,
    ).toHaveLength(5);
  });

  it('finds repeated non-linked stem frames and common rationale openers', () => {
    const questions = Array.from({ length: 4 }, (_, index) =>
      mcq(
        `unlinked-${index}`,
        `Which conclusion best explains the findings from study ${index + 1}?`,
        [
          'The measured effect was caused by the treatment.',
          'The result was caused by an unmeasured factor.',
          'The sample was too small to describe the effect.',
          'The study did not measure the outcome.',
        ],
        undefined,
        [
          'Correct: This is the supported conclusion for the data.',
          'Not quite: This is the unsupported conclusion for the data.',
          'Not quite: This is the incomplete conclusion for the data.',
          'Not quite: This is the unrelated conclusion for the data.',
        ],
      ),
    );
    const findings = checkMcqReuseQuality('psychology', questions);
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rule: 'repeated-non-linked-stem-frame' }),
        expect.objectContaining({ rule: 'rationale-opener-share' }),
      ]),
    );
    expect(
      checkMcqReuseQuality('psychology', questions).find(
        (finding) => finding.rule === 'rationale-opener-share',
      )?.message,
    ).toContain('this is the');
  });

  it('sets the stem-frame minimum to two percent of non-linked MCQs', () => {
    const fillers = Array.from({ length: 197 }, (_, index) =>
      mcq(
        `filler-${index}`,
        `A distinct question concerns topic ${index} and its separate concept.`,
        [
          'A correct option with enough words.',
          'Another plausible option.',
          'A third possible response.',
          'A fourth possible response.',
        ],
      ),
    );
    const frameItems = Array.from({ length: 5 }, (_, index) =>
      mcq(
        `frame-${index}`,
        'Which conclusion best explains the findings from this study?',
        [
          'The treatment caused the measured effect.',
          'An outside factor caused the result.',
          'The study measured a different outcome.',
          'The evidence does not support a conclusion.',
        ],
      ),
    );
    const fiveItemBank = checkMcqReuseQuality('psychology', [
      ...fillers,
      ...frameItems,
    ]);
    expect(
      fiveItemBank.some(
        (finding) =>
          finding.rule === 'repeated-non-linked-stem-frame' &&
          finding.questionIds?.filter((id) => id.startsWith('frame-'))
            .length === 5,
      ),
    ).toBe(true);
    expect(
      checkMcqReuseQuality('psychology', [
        ...fillers,
        ...frameItems.slice(0, 4),
      ]).some(
        (finding) =>
          finding.rule === 'repeated-non-linked-stem-frame' &&
          finding.questionIds?.some((id) => id.startsWith('frame-')),
      ),
    ).toBe(false);
  });
});
