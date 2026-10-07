import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { realContentWords } from '../src/content-real-words.js';
import { frameSkeletons } from '../src/frame-skeleton.js';
import { checkHeaderPasteQuality } from '../src/header-paste-rules.js';
import { checkSlotIntentQuality } from '../src/slot-intent-rules.js';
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

function mcq(
  id: string,
  stem: string,
  rationale: string,
): Extract<Question, { kind: 'mcq' }> {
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

function copies(question: Question, count: number, prefix: string): Question[] {
  return Array.from({ length: count }, (_, index) => ({
    ...question,
    id: `${prefix}-${index + 1}`,
  }));
}

function replaceOptionTopic(
  question: Question,
  id: string,
  topic: string,
): Question {
  if (question.kind !== 'mcq') return question;
  return {
    ...question,
    id,
    options: question.options.map((option) => ({
      ...option,
      text: option.text.replace(/glucose released/giu, topic),
    })),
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

  it('finds repeated option and rationale frames in independent practice items', () => {
    const source = mcq(
      'frame-source',
      'Which result best supports the proposed explanation?',
      'Correct: The observed measurement supports the proposed mechanism.',
    );
    const exactCopies = [source, ...copies(source, 2, 'exact-frame-copy')];
    const exactFindings = checkMcqFrameQuality('biology', exactCopies);
    expect(
      exactFindings.some((finding) => finding.rule === 'identical-option-set'),
    ).toBe(true);
    expect(
      exactFindings.some((finding) => finding.rule === 'stripped-rationale'),
    ).toBe(true);

    const phraseCopies = Array.from({ length: 8 }, (_, index) =>
      mcq(
        `phrase-frame-${index}`,
        `Which observation was recorded in sample ${index}?`,
        'Correct: The measured response supports the proposed biological mechanism.',
      ),
    );
    expect(
      checkMcqFrameQuality('biology', phraseCopies).some(
        (finding) => finding.rule === 'rationale-phrase-frame',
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

    const mathPhrases = Array.from({ length: 8 }, (_, index) =>
      mcq(
        `math-phrase-${index}`,
        `Evaluate expression ${index}.`,
        [
          '$1 2 3 4 5$',
          '$\\pi \\int_0^1 x\\,dx$',
          '$\\frac{1}{2}x^2$',
          '$x\\,dx=\\pi$',
          'The interval gives \\langle 1, 2 \\rangle.',
        ][index % 5]!,
      ),
    );
    expect(
      realContentWords('pi int 1 x dx \\frac{1}{2} \\langle 3 \\rangle', 2),
    ).toEqual([]);
    expect(
      checkMcqFrameQuality('calculus-bc', mathPhrases).filter(
        (finding) => finding.rule === 'rationale-phrase-frame',
      ),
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

  it('requires five reworded option sets but three exact option sets', () => {
    const source = fixtures.biology!.questions.find(
      (question) => question.id === 'biology-1.3-q03',
    )!;
    const fourSkeletonSets = [
      source,
      ...['oxygen produced', 'protein accumulated', 'cell growth measured'].map(
        (topic, index) =>
          replaceOptionTopic(source, `skeleton-four-${index}`, topic),
      ),
    ];
    expect(
      checkMcqFrameQuality('biology', fourSkeletonSets).some(
        (finding) => finding.rule === 'identical-option-set',
      ),
    ).toBe(false);

    const fiveSkeletonSets = [
      ...fourSkeletonSets,
      replaceOptionTopic(source, 'skeleton-five', 'enzyme activity recorded'),
    ];
    expect(
      checkMcqFrameQuality('biology', fiveSkeletonSets).some(
        (finding) => finding.rule === 'identical-option-set',
      ),
    ).toBe(true);

    expect(
      checkMcqFrameQuality('biology', [
        source,
        ...copies(source, 2, 'exact-option-copy'),
      ]).some((finding) => finding.rule === 'identical-option-set'),
    ).toBe(true);
  });

  it('flags one repeated intent across five independent stimulus sets', () => {
    const questions = Array.from({ length: 5 }, (_, index) => {
      const item = mcq(
        `repeated-intent-${index}`,
        'The response increased and then leveled off. Which explanation fits?',
        'The reaction can continue until another required resource becomes limiting.',
      );
      return {
        ...item,
        stimulusId: `biology-s${index + 1}`,
        options: item.options.map((option, optionIndex) => ({
          ...option,
          text:
            optionIndex === 0
              ? 'The reaction can continue until another resource becomes limiting.'
              : option.text,
        })),
      };
    });
    expect(
      checkSlotIntentQuality('biology', questions, []).some(
        (finding) => finding.rule === 'slot-intent',
      ),
    ).toBe(true);
  });

  it('catches unit-bearing table headers pasted into linked Biology text', () => {
    const biology = fixtures.biology!;
    const headerQuestions = biology.questions.filter(
      (question) => question.id === 'biology-3.2-q01',
    );
    expect(
      checkHeaderPasteQuality('biology', headerQuestions, biology.stimuli).some(
        (finding) => finding.rule === 'header-paste',
      ),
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
