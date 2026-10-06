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
  stimulusSentence: string;
  lowercaseAcronym: { questionId: string; stem: string; rationale: string };
};

const scoring = (
  criterion: string,
  acceptable: string,
  unacceptable: string,
) => ({
  points: 1,
  criterion,
  scoringNotes: { acceptable: [acceptable], unacceptable: [unacceptable] },
});

function frq(
  id: string,
  stem: string,
  rows: ReturnType<typeof scoring>[],
): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'frq',
    stem,
    difficulty: 2,
    source: 'generated',
    rubric: rows,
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

describe('scoring note template rules 16-19', () => {
  it('flags near-criterion acceptable and unacceptable notes from calculus-bc-8.1-q09', () => {
    const row = scoring(
      fixture.noteEchoes.criterion,
      fixture.noteEchoes.acceptable,
      fixture.noteEchoes.unacceptable,
    );
    const found = findings('calculus-bc', [
      frq(fixture.noteEchoes.questionId, fixture.noteEchoes.stem, [row]),
    ]);
    expect(found.filter((entry) => entry.rule === IDs.echo)).toHaveLength(2);
    const unrelated = scoring(
      'Explains the physical meaning of the measured rate.',
      'The answer names a unit and gives a relevant observation.',
      'The response confuses a rate with a total amount.',
    );
    expect(
      findings('calculus-bc', [
        frq('clean', 'Describe the trial.', [unrelated]),
      ]).filter((entry) => entry.rule === IDs.echo),
    ).toHaveLength(0);
    const logistic = fixture.noteEchoesLogistic;
    expect(
      findings('calculus-bc', [
        frq(logistic.questionId, logistic.stem, [
          scoring(
            logistic.criterion,
            logistic.acceptable,
            logistic.unacceptable,
          ),
        ]),
      ]).filter((entry) => entry.rule === IDs.echo),
    ).toHaveLength(2);
  });

  it('flags repeated note opening frames only after the course threshold', () => {
    const repeated = Array.from({ length: 10 }, (_, index) =>
      frq(`f${index}`, `Prompt ${index}`, [
        scoring(
          'Criterion differs by item.',
          `A student wrote a specific response for item number ${index} today.`,
          'A distinct error description is recorded here.',
        ),
      ]),
    );
    expect(
      findings('calculus-bc', repeated).some(
        (entry) => entry.rule === IDs.frame,
      ),
    ).toBe(true);
    expect(
      findings('calculus-bc', repeated.slice(0, 9)).some(
        (entry) => entry.rule === IDs.frame,
      ),
    ).toBe(false);
    const inMyWork = Array.from({ length: 10 }, (_, index) =>
      frq(`work-${index}`, `Prompt ${index}`, [
        scoring(
          'A specific criterion applies.',
          `In my work, I recorded a unique response for item ${index}.`,
          `The response describes a distinct misconception for item ${index}.`,
        ),
      ]),
    );
    expect(
      findings('calculus-bc', inMyWork).some(
        (entry) => entry.rule === IDs.frame,
      ),
    ).toBe(true);
  });

  it('flags each scoring note whose first word is a first-person pronoun', () => {
    const notes = [
      frq('first-person', 'Prompt', [
        scoring(
          'A criterion applies.',
          'I use the endpoint values to calculate the difference.',
          'A different explanation applies to this item.',
        ),
      ]),
    ];
    expect(
      findings('biology', notes).filter((entry) => entry.rule === IDs.frame),
    ).toHaveLength(1);
  });

  it('flags the duplicated biology-8.3-q10 note on different rubric rows', () => {
    const note = fixture.duplicateNote.note;
    const rows = [1, 2, 3, 4].map((index) =>
      scoring(
        `Criterion ${index}`,
        `A distinct acceptable response for rubric row ${index}.`,
        note,
      ),
    );
    expect(
      findings('biology', [
        frq(fixture.duplicateNote.questionId, fixture.duplicateNote.stem, rows),
      ]).some((entry) => entry.rule === IDs.within),
    ).toBe(true);
    expect(
      findings('biology', [
        frq('clean', 'Prompt', [
          scoring(
            'criterion',
            'A valid explanation is provided.',
            'An unrelated misconception is described.',
          ),
        ]),
      ]).some((entry) => entry.rule === IDs.within),
    ).toBe(false);
  });

  it('flags whole notes reused across FRQs but permits a single use', () => {
    const make = (id: string) =>
      frq(id, 'A separate prompt.', [
        scoring(
          'Criterion.',
          'A distinct acceptable explanation.',
          fixture.duplicateNote.note,
        ),
      ]);
    expect(
      findings('biology', [make('bio-q01'), make('bio-q02')]).some(
        (entry) => entry.rule === IDs.across,
      ),
    ).toBe(true);
    expect(
      findings('biology', [make('bio-q01')]).some(
        (entry) => entry.rule === IDs.across,
      ),
    ).toBe(false);
  });

  it('keeps distinct math-only notes distinct for duplicate detection', () => {
    const mathRows = [
      scoring('First criterion.', '$\\sqrt{5+4}=\\sqrt5+2$.', 'x=0'),
      scoring('Second criterion.', '$25-(-1)=24$.', 'y=0'),
    ];
    const itemFindings = findings('calculus-bc', [
      frq('calculus-bc-1.5-q10', 'Evaluate the expression.', mathRows),
      frq('calculus-bc-1.5-q11', 'Evaluate another expression.', [
        scoring('Third criterion.', '$2+2=4$.', '$z=0$'),
      ]),
    ]);
    expect(
      itemFindings.filter((entry) => entry.rule === 'duplicate-note-in-item'),
    ).toHaveLength(0);
    expect(
      itemFindings.filter(
        (entry) => entry.rule === 'duplicate-note-across-items',
      ),
    ).toHaveLength(0);
  });
});
