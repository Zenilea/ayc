import { z } from 'zod';

export const UnitSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  examWeight: z
    .object({
      min: z.number().min(0).max(100),
      max: z.number().min(0).max(100),
    })
    .refine((range) => range.min <= range.max),
});
/** Parse a real YYYY-MM-DD date without allowing Date to roll invalid days over. */
export function parseDay(value: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError('Expected a YYYY-MM-DD date');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError('Expected a real calendar date');
  }
  return [year, month, day];
}

/** A real calendar date written YYYY-MM-DD; "2027-02-30" must fail rather than roll over. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    try {
      parseDay(value);
      return true;
    } catch {
      return false;
    }
  }, 'Not a real calendar date');
export const ExamSchema = z.object({
  date: isoDate,
  session: z.enum(['morning', 'afternoon']),
  sourceUrl: z.string().url(),
});
export const FrqTypeSchema = z.enum([
  'interpret-experimental',
  'interpret-experimental-graphing',
  'scientific-investigation',
  'conceptual-analysis',
  'analyze-model',
  'analyze-data',
  'mathematical-routines',
  'translation-between-representations',
  'experimental-design-analysis',
  'qualitative-quantitative-translation',
  'calculator-active',
  'no-calculator',
  'article-analysis',
  'evidence-based',
]);
export type FrqType = z.infer<typeof FrqTypeSchema>;

export const FrqTypeNames: Record<FrqType, string> = {
  'interpret-experimental': 'Interpret and evaluate experimental results',
  'interpret-experimental-graphing':
    'Interpret and evaluate experimental results with graphing',
  'scientific-investigation': 'Scientific investigation',
  'conceptual-analysis': 'Conceptual analysis',
  'analyze-model': 'Analysis of a model or visual representation',
  'analyze-data': 'Data analysis',
  'mathematical-routines': 'Mathematical routines',
  'translation-between-representations': 'Translation between representations',
  'experimental-design-analysis': 'Experimental design and analysis',
  'qualitative-quantitative-translation':
    'Qualitative/quantitative translation',
  'calculator-active': 'Part A, graphing calculator required',
  'no-calculator': 'Part B, no calculator',
  'article-analysis': 'Article Analysis Question',
  'evidence-based': 'Evidence-Based Question',
};

const FrqSlotSchema = z.object({
  frqType: FrqTypeSchema,
  points: z.number().int().positive(),
});
const ExamPartSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('multiple-choice'),
    questionCount: z.number().int().positive(),
    minutes: z.number().int().positive(),
    calculator: z.enum(['none', 'required']).optional(),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('free-response'),
    minutes: z.number().int().positive(),
    slots: z.array(FrqSlotSchema).min(1),
  }),
]);
const ExamSectionSchema = z.object({
  weight: z.number().positive().max(1),
  parts: z.array(ExamPartSchema).min(1),
});
export const MockExamSchema = z
  .object({
    sectionI: ExamSectionSchema,
    sectionII: ExamSectionSchema,
    sourceUrl: z.string().url(),
    scoreBands: z
      .array(
        z.object({
          minRatio: z.number().min(0).max(1),
          score: z.number().int().min(1).max(5),
        }),
      )
      .length(5)
      .superRefine((bands, ctx) => {
        if (bands[0]?.minRatio !== 0 || bands[0]?.score !== 1) {
          ctx.addIssue({
            code: 'custom',
            message: 'Score bands must start at score 1 and ratio 0',
          });
        }
        for (let index = 1; index < bands.length; index++) {
          const current = bands[index];
          const previous = bands[index - 1];
          if (
            !current ||
            !previous ||
            current.score !== previous.score + 1 ||
            current.minRatio <= previous.minRatio
          ) {
            ctx.addIssue({
              code: 'custom',
              path: [index],
              message: 'Score bands must have increasing thresholds and scores',
            });
          }
        }
      }),
  })
  .superRefine((exam, ctx) => {
    if (Math.abs(exam.sectionI.weight + exam.sectionII.weight - 1) > 0.0001) {
      ctx.addIssue({
        code: 'custom',
        path: ['sectionII', 'weight'],
        message: 'Section weights must sum to 1',
      });
    }
  });
export const CourseSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    accent: z.enum(['teal', 'green', 'indigo', 'coral']),
    exam: ExamSchema,
    mockExam: MockExamSchema,
    units: z.array(UnitSchema),
  })
  .superRefine((course, ctx) => {
    const frqTypesByCourse: Record<string, string[]> = {
      biology: [
        'interpret-experimental',
        'interpret-experimental-graphing',
        'scientific-investigation',
        'conceptual-analysis',
        'analyze-model',
        'analyze-data',
      ],
      'physics-1': [
        'mathematical-routines',
        'translation-between-representations',
        'experimental-design-analysis',
        'qualitative-quantitative-translation',
      ],
      'calculus-bc': ['calculator-active', 'no-calculator'],
      psychology: ['article-analysis', 'evidence-based'],
    };
    course.mockExam.sectionI.parts.forEach((part, index) => {
      if (part.kind !== 'multiple-choice') {
        ctx.addIssue({
          code: 'custom',
          path: ['mockExam', 'sectionI', 'parts', index, 'kind'],
          message: 'Section I must contain multiple-choice parts',
        });
      }
      if (
        course.slug === 'calculus-bc' &&
        part.kind === 'multiple-choice' &&
        !part.calculator
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['mockExam', 'sectionI', 'parts', index, 'calculator'],
          message: 'Calculus BC parts require an explicit calculator rule',
        });
      }
      if (
        course.slug !== 'calculus-bc' &&
        part.kind === 'multiple-choice' &&
        part.calculator
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['mockExam', 'sectionI', 'parts', index, 'calculator'],
          message: 'Only Calculus BC parts use calculator flags',
        });
      }
    });
    course.mockExam.sectionII.parts.forEach((part, index) => {
      if (part.kind !== 'free-response') {
        ctx.addIssue({
          code: 'custom',
          path: ['mockExam', 'sectionII', 'parts', index, 'kind'],
          message: 'Section II must contain free-response parts',
        });
        return;
      }
      part.slots.forEach((slot, slotIndex) => {
        if (!frqTypesByCourse[course.slug]?.includes(slot.frqType)) {
          ctx.addIssue({
            code: 'custom',
            path: [
              'mockExam',
              'sectionII',
              'parts',
              index,
              'slots',
              slotIndex,
              'frqType',
            ],
            message: `FRQ type ${slot.frqType} does not belong to ${course.slug}`,
          });
        }
      });
    });
  });
const FlashcardSchema = z.object({
  id: z.string().regex(/^\d+\.\d+-[a-z0-9]+$/),
  front: z.string().min(1).max(200),
  back: z.string().min(1).max(400),
});
export const TopicSchema = z
  .object({
    id: z.string().regex(/^\d+\.\d+$/),
    title: z.string().min(1),
    objectives: z.array(z.string()),
    cedUrl: z.string().url(),
    keyIdeas: z.array(z.string()),
    lesson: z
      .object({
        explanation: z.string().min(1),
        example: z.object({
          prompt: z.string().min(1),
          solution: z.string().min(1),
        }),
      })
      .optional(),
    videos: z.array(
      z.object({
        youtubeId: z.string(),
        startSeconds: z.number().nonnegative().optional(),
      }),
    ),
    practice: z.object({
      official: z.array(z.object({ label: z.string(), url: z.string().url() })),
      bank: z.string().optional(),
    }),
    flashcards: z.array(FlashcardSchema).max(12).optional(),
  })
  .superRefine((topic, ctx) => {
    for (const [index, card] of (topic.flashcards ?? []).entries()) {
      if (!card.id.startsWith(`${topic.id}-`))
        ctx.addIssue({
          code: 'custom',
          path: ['flashcards', index, 'id'],
          message: 'Flashcard id must start with its topic id',
        });
    }
  });
const QuestionBaseSchema = z.object({
  id: z.string().min(1),
  topicId: z.string().regex(/^\d+\.\d+$/),
  stem: z.string().min(1),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  source: z.enum(['generated', 'official-link']),
  stimulusId: z
    .string()
    .regex(/^[a-z0-9-]+-s\d+$/)
    .optional(),
});
const McqOptionSchema = z.object({
  key: z.string(),
  text: z.string(),
  rationale: z.string(),
});
const RubricCriterionSchema = z.object({
  points: z.number().int().positive(),
  criterion: z.string(),
  scoringNotes: z
    .object({
      acceptable: z.array(z.string().min(1)).min(1),
      unacceptable: z.array(z.string().min(1)).min(1),
    })
    .optional(),
});
const frqPoints: Record<string, number> = {
  'interpret-experimental': 9,
  'interpret-experimental-graphing': 9,
  'scientific-investigation': 4,
  'conceptual-analysis': 4,
  'analyze-model': 4,
  'analyze-data': 4,
  'mathematical-routines': 10,
  'translation-between-representations': 12,
  'experimental-design-analysis': 10,
  'qualitative-quantitative-translation': 8,
  'calculator-active': 9,
  'no-calculator': 9,
  'article-analysis': 7,
  'evidence-based': 7,
};

export const QuestionSchema = z.discriminatedUnion('kind', [
  QuestionBaseSchema.extend({
    kind: z.literal('mcq'),
    options: z.array(McqOptionSchema).min(2),
    answer: z.string().min(1),
    calculator: z.enum(['none', 'required']).optional(),
  }).superRefine((question, ctx) => {
    const keys = question.options.map((option) => option.key);
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Multiple-choice option keys must be unique',
      });
    }
    if (!question.options.some((option) => option.key === question.answer))
      ctx.addIssue({
        code: 'custom',
        path: ['answer'],
        message: 'Answer must match an option key',
      });
  }),
  QuestionBaseSchema.extend({
    kind: z.literal('frq'),
    rubric: z.array(RubricCriterionSchema).min(1),
    frqType: z
      .enum([
        'interpret-experimental',
        'interpret-experimental-graphing',
        'scientific-investigation',
        'conceptual-analysis',
        'analyze-model',
        'analyze-data',
        'mathematical-routines',
        'translation-between-representations',
        'experimental-design-analysis',
        'qualitative-quantitative-translation',
        'calculator-active',
        'no-calculator',
        'article-analysis',
        'evidence-based',
      ])
      .optional(),
  }).superRefine((question, ctx) => {
    if (!question.frqType) return;
    if (!/\(a\)[\s\S]*\(b\)/i.test(question.stem)) {
      ctx.addIssue({
        code: 'custom',
        path: ['stem'],
        message: 'Typed FRQ stems must include labelled parts (a) and (b)',
      });
    }
    const points = frqPoints[question.frqType];
    if (
      question.rubric.reduce((sum, criterion) => sum + criterion.points, 0) !==
      points
    )
      ctx.addIssue({
        code: 'custom',
        path: ['rubric'],
        message: `Rubric points must sum to ${points} for ${question.frqType}`,
      });
    question.rubric.forEach((criterion, index) => {
      if (!criterion.scoringNotes)
        ctx.addIssue({
          code: 'custom',
          path: ['rubric', index, 'scoringNotes'],
          message: 'Typed FRQs require scoring notes for every criterion',
        });
    });
  }),
]);
export const StimulusSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+-s\d+$/),
  title: z.string().min(1),
  body: z.string().min(1),
  note: z.string().trim().min(1).optional(),
});
export type Course = z.infer<typeof CourseSchema>;
export type Exam = z.infer<typeof ExamSchema>;
export type MockExam = z.infer<typeof MockExamSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Stimulus = z.infer<typeof StimulusSchema>;

export * from './quality-checks';
