import { describe, expect, it } from 'vitest';
import type { Course, Question, Stimulus } from '../src/schema.js';
import {
  checkContentQuality,
  type ContentQualityRule,
} from '../src/content-quality-rules.js';

const course = (slug: string, frqTypes: string[] = []): Course =>
  ({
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
            slots: frqTypes.map((frqType) => ({ frqType, points: 1 })),
          },
        ],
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
  }) as Course;

type McqOption = Extract<Question, { kind: 'mcq' }>['options'][number];

function mcq(
  id: string,
  stem: string,
  options: McqOption[] = [
    { key: 'A', text: 'One', rationale: 'Correct: because.' },
    { key: 'B', text: 'Two', rationale: 'Not quite: because.' },
  ],
  fields: { calculator?: 'none' | 'required'; stimulusId?: string } = {},
): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 1,
    source: 'generated',
    options,
    answer: 'A',
    ...fields,
  };
}

function ruleFindings(
  slug: string,
  rule: ContentQualityRule,
  questions: Question[],
  stimuli: Stimulus[] = [],
  frqTypes: string[] = [],
) {
  return checkContentQuality({
    course: course(slug, frqTypes),
    questions,
    stimuli,
  }).filter((finding) => finding.rule === rule);
}

const options = [
  { key: 'A', text: 'One', rationale: 'Correct: because.' },
  { key: 'B', text: 'Two', rationale: 'Not quite: because.' },
];

describe('content quality rules', () => {
  it('limits repeated normalized stems within each pool', () => {
    const questions = Array.from({ length: 20 }, (_, index) =>
      mcq(
        `q${index}`,
        index < 4
          ? 'Find $x^2$ for value 3.'
          : `Distinct prompt ${['amber', 'blue', 'coral', 'dune'][index % 4]}?`,
        options,
        { calculator: 'none' },
      ),
    );
    expect(
      ruleFindings('calculus-bc', 'stem-template', questions),
    ).toHaveLength(0);
    questions[4] = mcq('q4', 'Find $x^2$ for value 4.', options, {
      calculator: 'none',
    });
    questions[5] = mcq('q5', 'Find $x^3$ for value 9.', options, {
      calculator: 'none',
    });
    expect(
      ruleFindings('calculus-bc', 'stem-template', questions),
    ).toHaveLength(6);
  });

  it('limits answer key position share in each pool', () => {
    const threeOptions = [
      ...options,
      { key: 'C', text: 'Three', rationale: 'Not quite: because.' },
    ];
    const balanced = Array.from({ length: 5 }, (_, index) => {
      const answerIndex = [0, 0, 1, 1, 2][index]!;
      const rotated = [
        ...threeOptions.slice(answerIndex),
        ...threeOptions.slice(0, answerIndex),
      ];
      return mcq(`balanced-${index}`, `Prompt ${index}?`, rotated);
    });
    expect(ruleFindings('biology', 'key-position', balanced)).toHaveLength(0);
    expect(
      ruleFindings('biology', 'key-position', [
        mcq('a', 'First?', threeOptions),
        mcq('b', 'Second?', threeOptions),
        mcq('c', 'Third?', threeOptions),
      ]),
    ).toHaveLength(3);
  });

  it('rejects rubric notes that copy criterion text', () => {
    const frq = (note: string): Question => ({
      id: 'frq-1',
      topicId: '1.1',
      kind: 'frq',
      stem: 'Answer (a) and (b).',
      difficulty: 1,
      source: 'generated',
      rubric: [
        {
          points: 1,
          criterion: 'Explains that the net force is zero.',
          scoringNotes: {
            acceptable: [note],
            unacceptable: ['No explanation.'],
          },
        },
      ],
    });
    expect(
      ruleFindings('physics-1', 'copied-scoring-note', [
        frq('Mentions equilibrium.'),
      ]),
    ).toHaveLength(0);
    expect(
      ruleFindings('physics-1', 'copied-scoring-note', [
        frq('Net force is zero'),
      ]),
    ).toHaveLength(1);
  });

  it('rejects note clauses reused across at least three different questions', () => {
    const sharedClause =
      'This repeated misconception clause appears in notes for unrelated questions';
    const frq = (
      id: string,
      note: string,
      field: 'acceptable' | 'unacceptable',
    ) => {
      const scoringNotes = {
        acceptable: ['Correct idea.'],
        unacceptable: ['Does not answer.'],
      };
      scoringNotes[field] = [note];
      return {
        id,
        topicId: '1.1',
        kind: 'frq' as const,
        stem: 'Answer (a) and (b).',
        difficulty: 1 as const,
        source: 'generated' as const,
        rubric: [
          {
            points: 1,
            criterion: 'Provides a topic-specific scientific explanation.',
            scoringNotes,
          },
        ],
      } satisfies Question;
    };
    const twoQuestions = [
      frq('biology-q01', `${sharedClause}, about cells.`, 'acceptable'),
      frq('biology-q02', `${sharedClause}; about genes.`, 'unacceptable'),
    ];
    expect(
      ruleFindings('biology', 'reused-note-clause', twoQuestions),
    ).toHaveLength(0);
    const shortClause = 'This clause has exactly six words';
    expect(
      ruleFindings(
        'biology',
        'reused-note-clause',
        ['biology-q04', 'biology-q05', 'biology-q06'].map((id) =>
          frq(id, `${shortClause}, with a topic detail.`, 'acceptable'),
        ),
      ),
    ).toHaveLength(0);

    const findings = ruleFindings('biology', 'reused-note-clause', [
      ...twoQuestions,
      frq('biology-q03', `${sharedClause}: about ecosystems.`, 'acceptable'),
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.questionIds).toEqual([
      'biology-q01',
      'biology-q02',
      'biology-q03',
    ]);
    expect(findings[0]?.message).toContain(
      sharedClause.toLowerCase().replaceAll(',', ''),
    );
  });

  it('rejects long stem passages repeated from a linked stimulus', () => {
    const body =
      'The sample was heated slowly until the measured pressure began to rise';
    const stimulus: Stimulus = { id: 'physics-1-s01', title: 'Test', body };
    expect(
      ruleFindings(
        'physics-1',
        'stimulus-repetition',
        [
          mcq('q1', 'What happened to pressure?', options, {
            stimulusId: stimulus.id,
          }),
        ],
        [stimulus],
      ),
    ).toHaveLength(0);
    expect(
      ruleFindings(
        'physics-1',
        'stimulus-repetition',
        [
          mcq('q1', `According to the report, ${body}?`, options, {
            stimulusId: stimulus.id,
          }),
        ],
        [stimulus],
      ),
    ).toHaveLength(1);
  });

  it('enforces course stimulus share targets', () => {
    const enough = Array.from({ length: 10 }, (_, index) =>
      mcq(
        `q${index}`,
        `Question ${index}?`,
        options,
        index < 3 ? { stimulusId: 'biology-s01' } : {},
      ),
    );
    expect(ruleFindings('biology', 'stimulus-share', enough)).toHaveLength(0);
    expect(
      ruleFindings(
        'biology',
        'stimulus-share',
        enough.map((question, index) =>
          index === 2
            ? mcq(`q${index}`, `Question ${index}?`, options)
            : question,
        ),
      ),
    ).toHaveLength(1);
  });

  it('requires six items for every exam-listed typed FRQ type', () => {
    const frq = (id: string): Question => ({
      id,
      topicId: '1.1',
      kind: 'frq',
      frqType: 'article-analysis',
      stem: 'Answer (a) and (b).',
      difficulty: 1,
      source: 'generated',
      rubric: [],
    });
    expect(
      ruleFindings(
        'psychology',
        'typed-frq-depth',
        Array.from({ length: 6 }, (_, i) => frq(`f${i}`)),
        [],
        ['article-analysis'],
      ),
    ).toHaveLength(0);
    expect(
      ruleFindings(
        'psychology',
        'typed-frq-depth',
        Array.from({ length: 5 }, (_, i) => frq(`f${i}`)),
        [],
        ['article-analysis'],
      ),
    ).toHaveLength(1);
  });

  it('requires math symbols and powers to be inside math delimiters', () => {
    expect(
      ruleFindings('calculus-bc', 'math-formatting', [
        mcq('q1', 'Find $x^2$ and $\\int x dx$.', options),
      ]),
    ).toHaveLength(0);
    expect(
      ruleFindings('calculus-bc', 'math-formatting', [
        mcq('q1', 'Find x^2, ∫x dx, y₁ and zᵃ.', options),
      ]),
    ).toHaveLength(1);
  });

  it('requires ambiguous multi-term integrands to be grouped', () => {
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq('q1', String.raw`Evaluate $\int (\sin(x^2)+2)\,dx$.`, options),
      ]),
    ).toHaveLength(0);
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq('q1', String.raw`Evaluate $\int \sin(x^2)+2\,dx$.`, options),
      ]),
    ).toHaveLength(1);
  });

  it('ends integrands at single-letter and Greek-command differentials', () => {
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq('q1', '$\\int u^{5}\\,du=u^{6}/6+C$', options),
      ]),
    ).toHaveLength(0);
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq('q1', '$\\int \\sin(t)+2\\,dt$', options),
      ]),
    ).toHaveLength(1);
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq('q1', '$\\int r^2\\,d\\theta$', options),
      ]),
    ).toHaveLength(0);
  });

  it('does not scan beyond a math span or past an equation assignment', () => {
    expect(
      ruleFindings('calculus-bc', 'ambiguous-integrand', [
        mcq(
          'q1',
          '$\\int_{0}^{2}f=3$ and $\\int_{2}^{5}f=-1,$ find the area. Add the values.',
          options,
        ),
      ]),
    ).toHaveLength(0);
  });

  it('checks Unicode superscripts and subscripts only inside math spans', () => {
    const unicodeLimits = '$\\int_{a}ᵇf=6$ and $\\intᵦᶜf=-2$ and $v²+O₂$';
    for (const courseSlug of ['calculus-bc', 'physics-1']) {
      expect(
        ruleFindings(courseSlug, 'math-formatting', [
          mcq('unicode-limits', unicodeLimits, options),
        ]),
      ).toHaveLength(1);
      expect(
        ruleFindings(courseSlug, 'math-formatting', [
          mcq('prose-units', 'The units are m/s² and O₂.', options),
        ]),
      ).toHaveLength(0);
    }
  });
});
