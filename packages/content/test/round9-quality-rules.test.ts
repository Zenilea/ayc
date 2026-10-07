import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { contentWordTokens } from '../src/content-word-tokens.js';
import { splitMathSegments } from '../src/math-segments.js';
import { checkMcqReuseQuality } from '../src/mcq-reuse-rules.js';
import { checkSlotIntentQuality } from '../src/slot-intent-rules.js';
import { checkMcqFrameQuality } from '../src/mcq-frame-rules.js';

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

const rationaleFixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/rationale-phrase-regressions.json', import.meta.url),
    'utf8',
  ),
) as {
  biology: string[];
  calculus: string[];
  physics: string[];
  calculusSubjectPhrases: {
    phrase: string;
    questionId: string;
    rationale: string;
    subjectWord: string;
  }[];
};

function rationaleItems(
  texts: string[],
  prefix: string,
  subjectPhrase?: string,
): Question[] {
  return texts.map((rationale, index) =>
    mcq(
      `${prefix}-${index}`,
      subjectPhrase
        ? `The ${subjectPhrase} in example ${index} determines the result.`
        : `Which explanation fits evidence set ${index}?`,
      ['The evidence supports this explanation.', 'Another possible choice.'],
      undefined,
      ['Correct: The evidence supports this answer.', rationale],
    ),
  );
}

describe('round 9 quality rules', () => {
  it('finds held-out Biology and Psychology frame repeats by similarity', () => {
    const biologyStems = [
      'How did the measured response change when the stimulus increased?',
      'How did the recorded response change when the stimulus increased?',
      'How did the observed response change when the stimulus increased?',
      'How did the measured outcome change when the stimulus increased?',
      'How did the recorded outcome change when the stimulus increased?',
    ];
    const biologyQuestions = biologyStems.map((stem, index) =>
      mcq(
        `heldout-bio-${index}`,
        stem,
        [
          'It increased.',
          'It decreased.',
          'It stayed constant.',
          'It varied randomly.',
        ],
        `heldout-bio-stimulus-${index}`,
      ),
    );
    const biologyStimuli: Stimulus[] = biologyQuestions.map(
      (question, index) => ({
        id: question.stimulusId!,
        title: `Light trial ${index}`,
        body: `A distinct plant sample was measured in chamber ${index}.`,
      }),
    );
    expect(
      checkSlotIntentQuality('biology', biologyQuestions, biologyStimuli),
    ).toHaveLength(1);

    const psychologyStems = [
      'How did memory performance change when practice increased?',
      'How did recall performance change when practice increased?',
      'How did memory performance change when rehearsal increased?',
      'How did recall performance change when rehearsal increased?',
      'How did memory performance change when practice increased?',
    ];
    const psychologyQuestions = psychologyStems.map((stem, index) =>
      mcq(
        `heldout-psych-${index}`,
        stem,
        [
          'It increased.',
          'It decreased.',
          'It stayed constant.',
          'It varied randomly.',
        ],
        `heldout-psych-stimulus-${index}`,
      ),
    );
    const psychologyStimuli: Stimulus[] = psychologyQuestions.map(
      (question, index) => ({
        id: question.stimulusId!,
        title: `Recall study ${index}`,
        body: `A separate participant group completed study ${index}.`,
      }),
    );
    expect(
      checkSlotIntentQuality(
        'psychology',
        psychologyQuestions,
        psychologyStimuli,
      ),
    ).toHaveLength(1);
  });

  it('keeps near-miss task frames separate in every course', () => {
    const cases = [
      [
        'biology',
        [
          'Which condition increases enzyme activity in this sample?',
          'Which result identifies a mutation in the sequence?',
          'Which pathway transports water across the membrane?',
          'Which evidence supports natural selection in a population?',
          'Which molecule stores energy after photosynthesis?',
        ],
      ],
      [
        'calculus-bc',
        [
          'Which interval contains the largest derivative value?',
          'Which function has a discontinuity at the endpoint?',
          'Which integral represents the enclosed area?',
          'Which series converges for the stated values?',
          'Which limit gives the tangent slope?',
        ],
      ],
      [
        'physics-1',
        [
          'Which force changes the direction of the moving cart?',
          'Which graph represents constant acceleration?',
          'Which energy transfer occurs during the collision?',
          'Which circuit component limits the current?',
          'Which wave property changes across the boundary?',
        ],
      ],
      [
        'psychology',
        [
          'Which memory process improves recall after practice?',
          'Which research method protects participant privacy?',
          'Which schedule produces the highest response rate?',
          'Which brain region supports emotional regulation?',
          'Which result demonstrates an observer bias?',
        ],
      ],
    ] as const;
    for (const [course, stems] of cases) {
      const questions = stems.map((stem, index) =>
        mcq(
          `${course}-near-miss-${index}`,
          `${stem} Give the reason for setup ${index}.`,
          [
            'The sample shows one specific mechanism.',
            'The result follows a separate mechanism.',
            'The evidence supports another mechanism.',
            'The setup rules out this mechanism.',
          ],
          `${course}-near-miss-stimulus-${index}`,
        ),
      );
      const stimuli: Stimulus[] = questions.map((question, index) => ({
        id: question.stimulusId!,
        title: `Independent setup ${index}`,
        body: `Conditions and measured variables differ in setup ${index}.`,
      }));
      expect(checkSlotIntentQuality(course, questions, stimuli)).toHaveLength(
        0,
      );
    }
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

  it('finds repeated generic distractor wording without flagging subject phrases', () => {
    const biology = rationaleItems(rationaleFixture.biology, 'bio-template');
    const biologyFindings = checkMcqFrameQuality('biology', biology).filter(
      (finding) => finding.rule === 'rationale-phrase-frame',
    );
    expect(biologyFindings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: expect.stringContaining('describes a different process'),
          questionIds: expect.arrayContaining([
            'bio-template-1',
            'bio-template-2',
          ]),
        }),
      ]),
    );

    for (const [course, phrases, subjectPhrase] of [
      ['calculus-bc', rationaleFixture.calculus, 'rate of change'],
      ['physics-1', rationaleFixture.physics, 'net force on the cart'],
    ] as const) {
      expect(
        checkMcqFrameQuality(
          course,
          rationaleItems(phrases, course, subjectPhrase),
        ).filter((finding) => finding.rule === 'rationale-phrase-frame'),
      ).toHaveLength(0);
    }
  });

  it('exempts a repeated phrase when each item names that subject', () => {
    const questions = Array.from({ length: 11 }, (_, index) =>
      mcq(
        `center-mass-${index}`,
        index % 2 === 0
          ? `Where is the center of mass in example ${index}?`
          : `Which motion follows from this setup ${index}?`,
        ['The evidence supports this answer.', 'Another possible choice.'],
        index % 2 === 0 ? undefined : `center-mass-stimulus-${index}`,
        [
          'Correct: The system follows the stated conservation rule.',
          'Not quite: The center of mass.',
        ],
      ),
    );
    const stimuli = questions.flatMap((question, index) =>
      question.stimulusId
        ? [
            {
              id: question.stimulusId,
              title: `Motion setup ${index}`,
              body: 'The center of mass starts at rest before the interaction.',
            },
          ]
        : [],
    );

    expect(
      checkMcqFrameQuality('physics-1', questions, stimuli).filter(
        (finding) => finding.rule === 'rationale-phrase-frame',
      ),
    ).toEqual([]);
  });

  it('exempts course vocabulary repeated across at least three item contexts', () => {
    for (const fixture of rationaleFixture.calculusSubjectPhrases) {
      const normalizedRationale = contentWordTokens(
        splitMathSegments(fixture.rationale)
          .segments.map((segment) =>
            segment.kind === 'math' ? ' # ' : segment.text,
          )
          .join(' '),
      ).join(' ');
      expect(normalizedRationale).toContain(fixture.phrase);
      const tags = [
        'amber',
        'birch',
        'copper',
        'denim',
        'elm',
        'frost',
        'granite',
      ];
      const rationales = [
        fixture.rationale,
        ...tags.map((tag) => `Not quite: ${fixture.phrase} ${tag}.`),
      ];
      const contextQuestions = Array.from({ length: 3 }, (_, index) =>
        mcq(
          `course-subject-${fixture.subjectWord}-${index}`,
          `A ${fixture.subjectWord} is relevant to this example ${index}.`,
          [
            'The selected response is supported.',
            'A separate response applies.',
          ],
          undefined,
          [
            `Correct: The result is recorded for context ${index}.`,
            `Not quite: This explanation concerns a distinct case ${index}.`,
          ],
        ),
      );
      const phraseQuestions = rationaleItems(
        rationales,
        `phrase-${fixture.questionId}`,
      );
      const twoContextFindings = checkMcqFrameQuality('calculus-bc', [
        ...phraseQuestions,
        ...contextQuestions.slice(0, 2),
      ]).filter((finding) => finding.rule === 'rationale-phrase-frame');
      expect(
        twoContextFindings.some((finding) =>
          finding.message.includes(`"${fixture.phrase}"`),
        ),
        fixture.questionId,
      ).toBe(true);

      const threeContextFindings = checkMcqFrameQuality('calculus-bc', [
        ...phraseQuestions,
        ...contextQuestions,
      ]).filter((finding) => finding.rule === 'rationale-phrase-frame');

      expect(threeContextFindings, fixture.questionId).toEqual([]);
    }
  });

  it('keeps rationale frames when their content words are rare in course items', () => {
    const cases = ['# instead of the', '# and omits the'];
    for (const [index, phrase] of cases.entries()) {
      const rationales = [
        `Not quite: ${phrase} amber.`,
        ...Array.from(
          { length: 7 },
          (_, tag) => `Not quite: ${phrase} case${tag}.`,
        ),
      ];
      const findings = checkMcqFrameQuality(
        'calculus-bc',
        rationaleItems(rationales, `rare-course-word-${index}`),
      ).filter((finding) => finding.rule === 'rationale-phrase-frame');

      expect(findings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            message: expect.stringContaining(`"${phrase}"`),
          }),
        ]),
      );
    }
  });
});
