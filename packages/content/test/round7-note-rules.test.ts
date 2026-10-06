import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question } from '../src/schema.js';
import { checkScoringNoteIntegrity } from '../src/scoring-note-integrity-rules.js';
import { noteEchoSimilarityScores } from '../src/scoring-note-template-rules.js';

type RegressionFixtures = Record<string, { questions: Question[] }>;

const fixtures = JSON.parse(
  readFileSync(
    new URL('./fixtures/round7-frame-regressions.json', import.meta.url),
    'utf8',
  ),
) as RegressionFixtures;

function noteQuestion(
  id: string,
  criterion: string,
  acceptable: string[],
  unacceptable: string[],
): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'frq',
    stem: 'Explain the observation.',
    difficulty: 1,
    source: 'generated',
    rubric: [
      {
        points: 1,
        criterion,
        scoringNotes: { acceptable, unacceptable },
      },
    ],
  };
}

function copies(question: Question, count: number, prefix: string): Question[] {
  return Array.from({ length: count }, (_, index) => ({
    ...question,
    id: `${prefix}-${index + 1}`,
  }));
}

describe('round 7 scoring note regressions', () => {
  it('flags first-person openings and repeated Biology note frames', () => {
    const biology = fixtures.biology!;
    const firstPersonSource = biology.questions.find(
      (question) => question.id === 'biology-1.7-q16',
    )!;
    const repeatedBiologyNotes = [
      firstPersonSource,
      ...copies(firstPersonSource, 12, 'biology-note-copy'),
    ];
    const findings = checkScoringNoteIntegrity('biology', repeatedBiologyNotes);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.message.includes('first person'),
      ),
    ).toBe(true);
    expect(
      findings.filter(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.message.includes('first person'),
      ).length,
    ).toBeGreaterThanOrEqual(13);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.questionId === 'biology-1.7-q16',
      ),
    ).toBe(true);
    expect(
      checkScoringNoteIntegrity(
        'calculus-bc',
        fixtures['calculus-bc']!.questions,
      ).some(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.questionId === 'calculus-bc-4.7-q09',
      ),
    ).toBe(true);
    expect(
      checkScoringNoteIntegrity('biology', [
        noteQuestion(
          'neutral',
          'Explains the result.',
          ['A correct explanation.'],
          ['A different misconception applies.'],
        ),
      ]).filter((finding) => finding.rule === 'note-frame'),
    ).toHaveLength(0);
  });

  it('normalizes light suffixes in two-word scoring-note openings', () => {
    const repeated = Array.from({ length: 10 }, (_, index) =>
      noteQuestion(
        `suffix-${index}`,
        'Explains the observation.',
        [`Cells increased at the measured endpoint ${index}.`],
        [`A separate misconception applies to this item ${index}.`],
      ),
    );
    expect(
      checkScoringNoteIntegrity('biology', repeated).some(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.message.includes('cell increas'),
      ),
    ).toBe(true);
    const belowMinimum = [
      ...repeated.slice(0, 9),
      noteQuestion(
        'suffix-distinct',
        'Explains the observation.',
        ['A distinct result is described.'],
        ['A different error applies to the item.'],
      ),
    ];
    expect(
      checkScoringNoteIntegrity('biology', belowMinimum).some(
        (finding) =>
          finding.rule === 'note-frame' &&
          finding.message.includes('cell increas'),
      ),
    ).toBe(false);
  });

  it('flags appended corrections in the named Biology and Physics notes', () => {
    const biologyCorrectionQuestions = fixtures.biology!.questions.filter(
      (question) =>
        ['biology-8.3-q10', 'biology-7.6-q10'].includes(question.id),
    );
    const biologyFindings = checkScoringNoteIntegrity(
      'biology',
      biologyCorrectionQuestions,
    );
    expect(
      biologyFindings.some(
        (finding) =>
          finding.rule === 'note-correction' &&
          finding.questionId === 'biology-8.3-q10' &&
          finding.message.includes('row 3'),
      ),
    ).toBe(true);
    expect(
      biologyFindings.filter(
        (finding) =>
          finding.rule === 'note-correction' &&
          finding.questionId === 'biology-7.6-q10',
      ),
    ).toHaveLength(2);
    expect(
      checkScoringNoteIntegrity('biology', [
        noteQuestion(
          'wrong-only',
          'Explains the result.',
          ['A correct explanation.'],
          ['The response reverses the relationship between the two groups.'],
        ),
      ]).filter((finding) => finding.rule === 'note-correction'),
    ).toHaveLength(0);
    expect(
      checkScoringNoteIntegrity('calculus-bc', [
        noteQuestion(
          'right-direction',
          'Describes the probe motion.',
          ['The probe moves toward the opening.'],
          ['The probe finishes moving to the right.'],
        ),
      ]).filter((finding) => finding.rule === 'note-correction'),
    ).toHaveLength(0);
    expect(
      checkScoringNoteIntegrity('biology', [
        noteQuestion(
          'explicit-correction',
          'Describes the response.',
          ['The response is a direct measurement.'],
          ['The correct interpretation uses the recorded response.'],
        ),
      ]).some((finding) => finding.rule === 'note-correction'),
    ).toBe(true);
    expect(
      checkScoringNoteIntegrity('physics-1', [
        noteQuestion(
          'math-only-correction',
          '$v_{inner}=3.0\\,\\text{m/s}$',
          ['$v_{inner}=3.0\\,\\text{m/s}$'],
          ['$v_{inner}=3.0\\,\\text{m/s}$; $v=3.0\\,\\text{m/s}$.'],
        ),
      ]).filter((finding) => finding.rule === 'note-correction'),
    ).toHaveLength(0);
    expect(
      checkScoringNoteIntegrity('physics-1', [
        noteQuestion(
          'shared-axis-terms',
          'Explains that the end-axis inertia is larger than the center-axis inertia.',
          ['The end-axis inertia is four times the center-axis inertia.'],
          [
            'The ratio is 0.25; the end-axis inertia is one-quarter the center-axis inertia.',
          ],
        ),
      ]).filter((finding) => finding.rule === 'note-correction'),
    ).toHaveLength(0);
    expect(
      checkScoringNoteIntegrity('biology', [
        noteQuestion(
          'only-is-not-a-follow-up',
          'Explains the result.',
          ['A separate correct explanation.'],
          ['The only issue is a different calculation error.'],
        ),
      ]).filter((finding) => finding.rule === 'note-correction'),
    ).toHaveLength(0);

    const physicsFindings = checkScoringNoteIntegrity(
      'physics-1',
      fixtures['physics-1']!.questions,
    );
    expect(
      physicsFindings.some(
        (finding) =>
          finding.rule === 'note-correction' &&
          finding.questionId === 'physics-1-5.3-q09' &&
          finding.message.includes('row 2'),
      ),
    ).toBe(true);
  });

  it('flags lowercase Psychology notes but ignores a leading variable', () => {
    const psychology = fixtures.psychology!;
    expect(
      checkScoringNoteIntegrity('psychology', psychology.questions).some(
        (finding) =>
          finding.rule === 'note-case' &&
          finding.questionId === 'psychology-3.5-q10' &&
          finding.message.includes('row 4'),
      ),
    ).toBe(true);
    const mathNote = noteQuestion(
      'math-note',
      'Find the value.',
      ['x = 2'],
      ['y = 4'],
    );
    expect(
      checkScoringNoteIntegrity('psychology', [mathNote]).filter(
        (finding) => finding.rule === 'note-case',
      ),
    ).toHaveLength(0);
  });

  it('calibrates criterion echoes for Psychology 5.3 row 4', () => {
    const question = fixtures.psychology!.questions.find(
      (item) => item.id === 'psychology-5.3-q10',
    )!;
    const scores = noteEchoSimilarityScores([question], []);
    expect(scores.slice(-2).map((score) => score.similarity)).toEqual([
      expect.any(Number),
      expect.any(Number),
    ]);
    expect(scores.at(-2)!.similarity).toBeGreaterThanOrEqual(0.8);
    expect(scores.at(-1)!.similarity).toBeGreaterThanOrEqual(0.6);

    const unrelated = noteQuestion(
      'not-an-echo',
      'Explains an unrelated biological process.',
      ['A different behavior changes after training.'],
      ['A historical event caused the response.'],
    );
    expect(
      noteEchoSimilarityScores([unrelated], []).every(
        (score) => score.similarity < 0.6,
      ),
    ).toBe(true);

    const mathOnly = noteQuestion(
      'math-only-echo',
      '$v_{inner}=3.0\\,\\text{m/s}$',
      ['$v_{inner}=3.0\\,\\text{m/s}$'],
      ['$v_{inner}=3.0\\,\\text{m/s}$'],
    );
    expect(noteEchoSimilarityScores([mathOnly], [])).toHaveLength(0);

    const shortProse = noteQuestion(
      'short-prose-echo',
      'States the partial sums approach one.',
      ['The partial sums approach 1.'],
      ['The partial sums approach 1/2.'],
    );
    expect(noteEchoSimilarityScores([shortProse], [])).toHaveLength(0);
  });
});
