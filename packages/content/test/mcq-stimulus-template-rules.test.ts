import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkContentQuality } from '../src/content-quality-rules.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/content-template-defects.json', import.meta.url),
    'utf8',
  ),
) as {
  noteEchoes: {
    questionId: string;
    stem: string;
    criterion: string;
    acceptable: string;
    unacceptable: string;
  };
  noteEchoesLogistic: {
    questionId: string;
    stem: string;
    criterion: string;
    acceptable: string;
    unacceptable: string;
  };
  duplicateNote: { questionId: string; stem: string; note: string };
  identicalOptions: string[];
  psychologyOptions: string[];
  psychologyRationale: string;
  strippedRationale: string;
  stimulusFrameSentences: string[];
  lowercaseAcronym: { questionId: string; stem: string; rationale: string };
};

function mcq(
  id: string,
  stem: string,
  options: string[],
  rationale = 'Correct: A distinct explanation for this choice.',
): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 2,
    source: 'generated',
    answer: 'A',
    options: options.map((text, index) => ({
      key: String.fromCharCode(65 + index),
      text,
      rationale,
    })),
  };
}

function findings(
  slug: string,
  questions: Question[],
  stimuli: Stimulus[] = [],
) {
  const course = {
    slug,
    title: slug,
    accent: 'teal',
    exam: {
      date: '2027-05-01',
      session: 'morning',
      sourceUrl: 'https://example.com',
    },
    mockExam: {
      sectionI: {
        weight: 0.5,
        parts: [
          {
            id: 'mcq',
            kind: 'multiple-choice',
            questionCount: 20,
            minutes: 20,
          },
        ],
      },
      sectionII: {
        weight: 0.5,
        parts: [
          {
            id: 'frq',
            kind: 'free-response',
            minutes: 20,
            slots: [{ frqType: 'article-analysis', points: 1 }],
          },
        ],
      },
      sourceUrl: 'https://example.com',
      scoreBands: [0, 0.2, 0.4, 0.6, 0.8].map((minRatio, index) => ({
        minRatio,
        score: index + 1,
      })),
    },
    units: [],
  } as never;
  return checkContentQuality({ course, questions, stimuli });
}

const IDs = {
  echo: 'note-echoes-criterion',
  frame: 'note-frame',
  within: 'duplicate-note-in-item',
  across: 'duplicate-note-across-items',
  options: 'identical-option-set',
  rationale: 'stripped-rationale',
  stimulus: 'stimulus-frame',
  acronym: 'acronym-case',
} as const;

describe('MCQ and stimulus template rules 20-23', () => {
  it('flags the real biology option set regardless of option order and ignores short sets', () => {
    const base = fixture.identicalOptions;
    const repeated = Array.from({ length: 3 }, (_, index) =>
      mcq(
        `bio-${index}`,
        `Different stem ${index}?`,
        index === 1 ? [...base].reverse() : base,
      ),
    );
    expect(
      findings('biology', repeated).some((entry) => entry.rule === IDs.options),
    ).toBe(true);
    const short = ['It increases', 'It decreases', 'It stays the same'];
    expect(
      findings(
        'physics-1',
        Array.from({ length: 3 }, (_, index) =>
          mcq(`p-${index}`, `Prompt ${index}?`, short),
        ),
      ).some((entry) => entry.rule === IDs.options),
    ).toBe(false);
    const psychology = Array.from({ length: 3 }, (_, index) =>
      mcq(
        `psych-${index}`,
        `Study design question ${index}?`,
        fixture.psychologyOptions,
      ),
    );
    expect(
      findings('psychology', psychology).some(
        (entry) => entry.rule === IDs.options,
      ),
    ).toBe(true);
  });

  it('strips question and stimulus context before grouping repeated rationales', () => {
    const fixed = fixture.strippedRationale.replace(
      'dna template amount and rna synthesis experiment',
      'In this experiment',
    );
    const questions = Array.from({ length: 3 }, (_, index) =>
      mcq(
        `bio-${index}`,
        `Question ${['A', 'B', 'C'][index]} asks for an unrelated concept.`,
        [
          'One distinct answer option with detail.',
          'Another distinct answer option with detail.',
        ],
        fixed,
      ),
    );
    expect(
      findings('biology', questions).some(
        (entry) => entry.rule === IDs.rationale,
      ),
    ).toBe(true);
    expect(
      findings('biology', [
        mcq(
          'single',
          'Prompt',
          ['First option has enough words.', 'Second option has enough words.'],
          'Correct: One rationale has a unique explanation for the result.',
        ),
      ]).some((entry) => entry.rule === IDs.rationale),
    ).toBe(false);
    const titles = [
      'Working memory and interruption',
      'Genes and caregiving in temperament',
      'Sleep and later word-pair recall',
    ];
    const psychStimuli = titles.map((title, index) => ({
      id: `psychology-s${String(index + 1).padStart(2, '0')}`,
      title,
      body: `A practice summary of a fictional study. ${title} was described.`,
    }));
    const psychQuestions = titles
      .map((title, index) =>
        mcq(
          `psych-${index}`,
          `What was measured in ${title}?`,
          [
            'One distinct answer option with detail.',
            'Another distinct answer option with detail.',
          ],
          fixture.psychologyRationale.replace(
            'Working memory and interruption',
            title,
          ),
        ),
      )
      .map((question, index) => ({
        ...question,
        stimulusId: psychStimuli[index]!.id,
      }));
    expect(
      findings('psychology', psychQuestions, psychStimuli).some(
        (entry) => entry.rule === IDs.rationale,
      ),
    ).toBe(true);
  });

  it('flags recurring common-token stimulus sentence skeletons and repeated table sizes', () => {
    const repeated = fixture.stimulusFrameSentences.map(
      (sentence, index): Stimulus => ({
        id: `biology-s${String(index + 1).padStart(2, '0')}`,
        title: `Study ${index}`,
        body: `${sentence}\n\n| condition | value |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n| C | 3 |`,
      }),
    );
    expect(
      findings('biology', [], repeated).some(
        (entry) => entry.rule === IDs.stimulus,
      ),
    ).toBe(true);
    const varied = repeated.map((item, index) => ({
      ...item,
      body: [
        `Cells divide by mitosis under these conditions.`,
        `A predator reduces prey abundance.`,
        `The pendulum swings through a measured angle.`,
        `Researchers sequence a coding region.`,
        `The lens focuses incoming light.`,
      ][index]!,
    }));
    expect(
      findings('physics-1', [], varied).some(
        (entry) => entry.rule === IDs.stimulus,
      ),
    ).toBe(false);
    const tables = Array.from({ length: 10 }, (_, index): Stimulus => ({
      id: `biology-s${String(index + 11).padStart(2, '0')}`,
      title: `Table ${index}`,
      body: [
        `Context ${index}.`,
        '| condition | value |',
        '| --- | --- |',
        '| A | 1 |',
        '| B | 2 |',
        '| C | 3 |',
        '| D | 4 |',
      ].join('\n'),
    }));
    expect(
      findings('biology', [], tables).some(
        (entry) => entry.rule === IDs.stimulus,
      ),
    ).toBe(true);
    expect(
      findings(
        'biology',
        [],
        tables.map((stimulus, index) =>
          index < 6
            ? stimulus
            : { ...stimulus, body: stimulus.body.replace('| D | 4 |', '') },
        ),
      ).some((entry) => entry.rule === IDs.stimulus),
    ).toBe(false);
  });

  it('catches lowercase biological acronyms and accepts their uppercase forms', () => {
    const q = fixture.lowercaseAcronym;
    const lower = mcq(
      q.questionId,
      q.stem,
      [
        'DNA is the template molecule in this process.',
        'RNA is the measured product here.',
      ],
      q.rationale,
    );
    expect(
      findings('biology', [lower]).some((entry) => entry.rule === IDs.acronym),
    ).toBe(true);
    const uppercase = mcq(
      'upper',
      'What molecule is measured?',
      ['DNA template amount', 'RNA synthesized'],
      'Correct: DNA amount changed while RNA was measured.',
    );
    expect(
      findings('biology', [uppercase]).some(
        (entry) => entry.rule === IDs.acronym,
      ),
    ).toBe(false);
  });
});
