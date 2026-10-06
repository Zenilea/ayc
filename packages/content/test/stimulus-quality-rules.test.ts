import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkStimulusQuality } from '../src/stimulus-quality-rules.js';

const options = [
  { key: 'A', text: 'One', rationale: 'Correct: because.' },
  { key: 'B', text: 'Two', rationale: 'Not quite: because.' },
];

function mcq(id: string, stem: string, stimulusId?: string): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 1,
    source: 'generated',
    options,
    answer: 'A',
    ...(stimulusId ? { stimulusId } : {}),
  };
}

function findings(
  rule:
    | 'uniform-stimulus-set-size'
    | 'stimulus-first-sentence-reuse'
    | 'label-table-stimulus',
  questions: Question[],
  stimuli: Stimulus[],
  course = 'biology',
) {
  return checkStimulusQuality(course, questions, stimuli).filter(
    (finding) => finding.rule === rule,
  );
}

describe('stimulus quality rules', () => {
  it('checks uniform sizes only across five or more multi-item sets', () => {
    const questionsForSetSizes = (setSizes: number[]) =>
      setSizes.flatMap((size, setIndex) =>
        Array.from({ length: size }, (_, itemIndex) =>
          mcq(
            `q-${setIndex}-${itemIndex}`,
            `Question ${setIndex}-${itemIndex}?`,
            `biology-s${String(setIndex + 1).padStart(2, '0')}`,
          ),
        ),
      );

    expect(
      findings(
        'uniform-stimulus-set-size',
        questionsForSetSizes([1, 1, 1, 1, 1, 1]),
        [],
        'calculus-bc',
      ),
    ).toHaveLength(0);
    expect(
      findings(
        'uniform-stimulus-set-size',
        questionsForSetSizes([3, 3, 3, 3, 3]),
        [],
      ),
    ).toHaveLength(1);
    expect(
      findings(
        'uniform-stimulus-set-size',
        questionsForSetSizes([3, 3, 3, 3, 2]),
        [],
      ),
    ).toHaveLength(0);
  });

  it('rejects a normalized opening sentence reused by three stimuli', () => {
    const repeated = 'Researchers recorded the results across four trials';
    const twoStimuli: Stimulus[] = [
      {
        id: 'biology-s01',
        title: 'First',
        body: `${repeated}. First details follow.`,
      },
      {
        id: 'biology-s02',
        title: 'Second',
        body: `${repeated.toLowerCase()}! Second details follow.`,
      },
    ];
    expect(
      findings('stimulus-first-sentence-reuse', [], twoStimuli),
    ).toHaveLength(0);

    const matches = findings(
      'stimulus-first-sentence-reuse',
      [],
      [
        ...twoStimuli,
        {
          id: 'biology-s03',
          title: 'Third',
          body: `${repeated}? Third details follow.`,
        },
      ],
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.stimulusIds).toEqual([
      'biology-s01',
      'biology-s02',
      'biology-s03',
    ]);
    expect(matches[0]?.message).toContain(
      'researchers recorded the results across four trials',
    );
  });

  it('ignores a shared fictional-study disclosure but checks the next sentence', () => {
    const disclosure = 'A practice summary of a fictional longitudinal study.';
    const distinctNextSentences: Stimulus[] = [
      {
        id: 'psychology-s01',
        title: 'Study one',
        body: `${disclosure} Researchers measured recall after music exposure.`,
      },
      {
        id: 'psychology-s02',
        title: 'Study two',
        body: `${disclosure} Participants rated their alertness each morning.`,
      },
      {
        id: 'psychology-s03',
        title: 'Study three',
        body: `${disclosure} Investigators compared responses to two surveys.`,
      },
    ];
    expect(
      findings(
        'stimulus-first-sentence-reuse',
        [],
        distinctNextSentences,
        'psychology',
      ),
    ).toHaveLength(0);

    const sharedNextSentence =
      'Researchers measured recall after music exposure.';
    const crossSectionalDisclosure =
      'A practice summary of a fictional cross-sectional survey.';
    const repeatedOpenings = [
      {
        ...distinctNextSentences[0]!,
        body: `${crossSectionalDisclosure} ${sharedNextSentence} Scores were recorded immediately.`,
      },
      {
        ...distinctNextSentences[1]!,
        body: `${crossSectionalDisclosure} ${sharedNextSentence} Scores were recorded the next day.`,
      },
      {
        ...distinctNextSentences[2]!,
        body: `${crossSectionalDisclosure} ${sharedNextSentence} Scores were reviewed by another team.`,
      },
    ];
    const matches = findings(
      'stimulus-first-sentence-reuse',
      [],
      repeatedOpenings,
      'psychology',
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.stimulusIds).toEqual([
      'psychology-s01',
      'psychology-s02',
      'psychology-s03',
    ]);
    expect(matches[0]?.message).toContain(
      'researchers measured recall after music exposure',
    );
  });

  it('rejects label tables when every linked question names exactly one row', () => {
    const alphaStimulus: Stimulus = {
      id: 'biology-s11',
      title: 'Trial results',
      body: [
        'Results from four trials are shown below.',
        '',
        '| Situation | Result |',
        '| --- | --- |',
        '| A | 12 |',
        '| B | 14 |',
        '| C | 18 |',
        '| D | 20 |',
      ].join('\n'),
    };
    const alphaQuestions = ['A', 'B', 'C', 'D'].map((label, index) =>
      mcq(
        `alpha-${index}`,
        `What happened in situation ${label}?`,
        alphaStimulus.id,
      ),
    );
    expect(
      findings('label-table-stimulus', alphaQuestions, [alphaStimulus]),
    ).toHaveLength(1);

    const nonDiscreteQuestions = [
      ...alphaQuestions.slice(0, 3),
      mcq('alpha-comparison', 'Compare situations A and B.', alphaStimulus.id),
    ];
    expect(
      findings('label-table-stimulus', nonDiscreteQuestions, [alphaStimulus]),
    ).toHaveLength(0);

    const numericStimulus: Stimulus = {
      ...alphaStimulus,
      id: 'biology-s12',
      body: alphaStimulus.body.replace(
        '| A | 12 |\n| B | 14 |\n| C | 18 |\n| D | 20 |',
        '| 1 | 12 |\n| 2 | 14 |\n| 3 | 18 |\n| 4 | 20 |',
      ),
    };
    const numericQuestions = [1, 2, 3, 4].map((label, index) =>
      mcq(
        `numeric-${index}`,
        `What happened in situation ${label}?`,
        numericStimulus.id,
      ),
    );
    expect(
      findings('label-table-stimulus', numericQuestions, [numericStimulus]),
    ).toHaveLength(1);
  });
});
