import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { frameSkeletons } from '../src/frame-skeleton.js';
import { checkHeaderPasteQuality } from '../src/header-paste-rules.js';
import { checkLinkedStemQuality } from '../src/linked-stem-quality-rules.js';
import { checkMcqFrameQuality } from '../src/mcq-frame-rules.js';

type RegressionFixtures = Record<
  string,
  { questions: Question[]; stimuli: Stimulus[] }
>;

const fixtures = JSON.parse(
  readFileSync(
    new URL('./fixtures/round7-frame-regressions.json', import.meta.url),
    'utf8',
  ),
) as RegressionFixtures;

function mcq(id: string, stem: string, rationale: string): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 1,
    source: 'generated',
    options: [
      {
        key: 'A',
        text: 'A sufficiently long answer choice for this item',
        rationale,
      },
      {
        key: 'B',
        text: 'Another sufficiently long answer choice here',
        rationale,
      },
      {
        key: 'C',
        text: 'A third sufficiently long answer choice here',
        rationale,
      },
      {
        key: 'D',
        text: 'A fourth sufficiently long answer choice here',
        rationale,
      },
    ],
    answer: 'A',
  };
}

describe('round 7 content frame regressions', () => {
  it('builds course-frequency skeletons with collapsed content slots', () => {
    const documents = Array.from({ length: 10 }, (_, index) => ({
      id: `doc-${index}`,
      text: index === 0 ? 'common frame value 42' : 'common frame detail',
    }));
    const skeletons = frameSkeletons(documents);
    expect(skeletons[0]?.skeleton.slice(0, 2)).toEqual(['common', 'frame']);
    expect(skeletons[0]?.skeleton).not.toContain('#');
    expect(skeletons[0]?.skeleton.at(-1)).toBe('_');
  });

  it('groups reworded option sets and rationale frames in current Biology items', () => {
    const biology = fixtures.biology!;
    const findings = checkMcqFrameQuality('biology', biology.questions);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'identical-option-set' &&
          finding.questionIds?.includes('biology-1.3-q03'),
      ),
    ).toBe(true);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'stripped-rationale' &&
          finding.questionIds?.includes('biology-1.3-q02'),
      ),
    ).toBe(true);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'rationale-phrase-frame' &&
          finding.message.includes('the sds summarize spread around'),
      ),
    ).toBe(true);
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'rationale-phrase-frame' &&
          finding.message.includes('replicate scatter affects confidence in'),
      ),
    ).toBe(true);
    const psychologyFindings = checkMcqFrameQuality(
      'psychology',
      fixtures.psychology!.questions,
    );
    expect(
      psychologyFindings.some(
        (finding) =>
          finding.rule === 'rationale-phrase-frame' &&
          finding.message.includes('outcome used to compare participants'),
      ),
    ).toBe(true);
    const calculusFindings = checkMcqFrameQuality(
      'calculus-bc',
      fixtures['calculus-bc']!.questions,
    );
    expect(
      calculusFindings.some(
        (finding) =>
          finding.rule === 'rationale-phrase-frame' &&
          finding.message.includes('this choice uses an incorrect'),
      ),
    ).toBe(true);
  });

  it('ignores short option sets and phrases repeated in stems', () => {
    const shortSet = ['It increases', 'It decreases', 'It stays the same'];
    const domainSentence =
      'The fundamental theorem of calculus applies to this exact example.';
    const questions = Array.from({ length: 8 }, (_, index) => ({
      ...mcq(`short-${index}`, domainSentence, domainSentence),
      options: shortSet.map((text, optionIndex) => ({
        key: String.fromCharCode(65 + optionIndex),
        text,
        rationale: domainSentence,
      })),
    }));
    const findings = checkMcqFrameQuality('calculus-bc', questions);
    expect(
      findings.filter((finding) => finding.rule === 'identical-option-set'),
    ).toHaveLength(0);
    expect(
      findings.filter((finding) => finding.rule === 'rationale-phrase-frame'),
    ).toHaveLength(0);

    const formulaQuestions = Array.from({ length: 4 }, (_, index) => ({
      ...mcq(
        `formula-${index}`,
        `Evaluate the expression in set ${index}.`,
        `s${index}`,
      ),
      options: [
        '$x^2 + 2x + 1 = 0$',
        '$x^2 + 3x + 2 = 0$',
        '$x^2 + 4x + 3 = 0$',
        'ln|(x+1)(x+3)|+C',
        '(1/2)ln|x+1|+ln|x+3|+C',
        'ln|(x+1)/(x+3)|+C',
      ].map((text, optionIndex) => ({
        key: String.fromCharCode(65 + optionIndex),
        text,
        rationale: 'The expression differs by its coefficients.',
      })),
    }));
    expect(
      checkMcqFrameQuality('calculus-bc', formulaQuestions).filter(
        (finding) => finding.rule === 'identical-option-set',
      ),
    ).toHaveLength(0);
  });

  it('finds the ordered stimulus set intent sequence in Biology fixtures', () => {
    const biology = fixtures.biology!;
    const findings = checkLinkedStemQuality(
      'biology',
      biology.questions,
      biology.stimuli,
    );
    expect(
      findings.some(
        (finding) =>
          finding.rule === 'repeated-stimulus-sequence' &&
          finding.message.includes('design'),
      ),
    ).toBe(true);

    const unrelated = [
      mcq(
        'single-1',
        'Which color was selected for the display?',
        'A distinct explanation.',
      ),
      mcq(
        'single-2',
        'Which font was selected for the display?',
        'Another explanation.',
      ),
    ];
    expect(
      checkLinkedStemQuality('biology', unrelated, []).filter(
        (finding) => finding.rule === 'repeated-stimulus-sequence',
      ),
    ).toHaveLength(0);
  });

  it('catches unit-bearing table headers pasted into linked Biology text', () => {
    const biology = fixtures.biology!;
    expect(
      checkHeaderPasteQuality(
        'biology',
        biology.questions,
        biology.stimuli,
      ).some((finding) => finding.rule === 'header-paste'),
    ).toBe(true);
    const cleanStimulus: Stimulus = {
      id: 'biology-s-clean',
      title: 'Groups',
      body: '| Group (A) | Result |\n| --- | --- |\n| A | 1 |',
    };
    expect(
      checkHeaderPasteQuality(
        'biology',
        [mcq('clean', 'Which group changed?', 'The answer is supported.')],
        [cleanStimulus],
      ),
    ).toHaveLength(0);
  });
});
