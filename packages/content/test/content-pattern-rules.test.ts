import { describe, expect, it } from 'vitest';
import type { Course, Question, Stimulus } from '../src/schema.js';
import { checkContentQuality } from '../src/content-quality-rules.js';

const course = {
  slug: 'biology',
  title: 'Biology',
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
        { id: 'mcq', kind: 'multiple-choice', questionCount: 20, minutes: 20 },
      ],
    },
    sectionII: {
      weight: 0.5,
      parts: [{ id: 'frq', kind: 'free-response', minutes: 20, slots: [] }],
    },
    sourceUrl: 'https://example.com',
    scoreBands: [
      { minRatio: 0, score: 1 },
      { minRatio: 0.2, score: 2 },
      { minRatio: 0.4, score: 3 },
      { minRatio: 0.6, score: 4 },
      { minRatio: 0.8, score: 5 },
    ],
  },
  units: [],
} as Course;

const mcq = (
  id: string,
  stem: string,
  rationale = 'Correct: a distinct explanation for this question.',
  stimulusId?: string,
): Question => ({
  id,
  topicId: '1.1',
  kind: 'mcq',
  stem,
  difficulty: 1,
  source: 'generated',
  options: [
    { key: 'A', text: 'Answer one', rationale },
    {
      key: 'B',
      text: 'Answer two',
      rationale: 'Not quite: a different explanation.',
    },
  ],
  answer: 'A',
  ...(stimulusId ? { stimulusId } : {}),
});

const frq = (id: string, note: string): Question => ({
  id,
  topicId: '1.1',
  kind: 'frq',
  stem: 'Explain the result.',
  difficulty: 1,
  source: 'generated',
  rubric: [
    {
      points: 1,
      criterion: 'Gives a specific explanation of the observed result.',
      scoringNotes: {
        acceptable: [note],
        unacceptable: ['The response does not address the evidence.'],
      },
    },
  ],
});

function find(rule: string, questions: Question[], stimuli: Stimulus[] = []) {
  return checkContentQuality({ course, questions, stimuli }).filter(
    (finding) => finding.rule === rule,
  );
}

describe('content pattern quality rules', () => {
  it('flags a rationale repeated in three questions, but not two', () => {
    const repeated =
      'Not quite: this explanation describes the same measured outcome in each case 47.';
    const two = [
      mcq('q1', 'Stem one?', repeated),
      mcq('q2', 'Stem two?', repeated),
    ];
    expect(find('repeated-rationale', two)).toHaveLength(0);
    const three = [
      ...two,
      mcq('q3', 'Stem three?', repeated.replace('47', '99')),
    ];
    expect(find('repeated-rationale', three)).toHaveLength(1);
    expect(find('repeated-rationale', three)[0]?.questionIds).toEqual([
      'q1',
      'q2',
      'q3',
    ]);
  });

  it('reports numbers at six significant digits and ignores five', () => {
    expect(
      find('excess-precision', [mcq('five', 'Measure 12345 units.')]),
    ).toHaveLength(0);
    expect(
      find('excess-precision', [mcq('six', 'Measure 123456 units.')]),
    ).toHaveLength(1);
    expect(
      find('excess-precision', [mcq('zeros', 'Measure 000123456 units.')]),
    ).toHaveLength(1);
    expect(
      find('excess-precision', [mcq('integer', 'Measure 120000 units.')]),
    ).toHaveLength(0);
    expect(
      find('excess-precision', [mcq('decimal', 'Measure 1.20000 units.')]),
    ).toHaveLength(1);
    const optionPrecision = mcq('option', 'Measure 12345 units.');
    if (optionPrecision.kind === 'mcq') {
      optionPrecision.options[1]!.text = 'The result is 123456.';
    }
    expect(find('excess-precision', [optionPrecision])[0]?.message).toContain(
      'option B',
    );
    const stimulus: Stimulus = {
      id: 'biology-s01',
      title: 'Measurements',
      body: 'The value was 123456.',
    };
    expect(find('excess-precision', [], [stimulus])[0]?.message).toContain(
      '123456',
    );
  });

  it('flags an eight-word scoring sentence copied between FRQs, but not seven', () => {
    const seven = 'This sentence has just seven distinct words';
    expect(
      find('copied-scoring-note-sentence', [
        frq('f1', seven),
        frq('f2', seven),
      ]),
    ).toHaveLength(0);
    const eight = 'This sentence contains exactly eight distinct words here';
    const finding = find('copied-scoring-note-sentence', [
      frq('f1', eight),
      frq('f2', ` ${eight.toLowerCase()}.`),
    ]);
    expect(finding).toHaveLength(1);
    expect(finding[0]?.questionIds).toEqual(['f1', 'f2']);
  });
});
