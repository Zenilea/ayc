import { z } from 'zod';

export const uuidSchema = z.string().uuid();
const rubricCriterionSchema = z.object({
  points: z.number(),
  criterion: z.string(),
});
const frqGradeSchema = z.object({
  criteria: z.array(
    z.object({ awarded: z.number(), max: z.number(), feedback: z.string() }),
  ),
  total: z.number(),
  max: z.number(),
  summary: z.string(),
  model: z.string().optional(),
});
const revealSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('mcq'),
    correct: z.boolean(),
    answer: z.string(),
    rationales: z.record(z.string(), z.string()),
    attemptId: uuidSchema.optional(),
  }),
  z.object({
    kind: z.literal('frq'),
    rubric: z.array(rubricCriterionSchema),
    attemptId: uuidSchema.optional(),
    grade: frqGradeSchema.nullable().optional(),
    answerTruncated: z.boolean().optional(),
  }),
]);
const threadChoiceSchema = z.object({
  id: uuidSchema,
  course: z.string(),
  topicId: z.string(),
  title: z.string(),
  updatedAt: z
    .union([z.string(), z.date()])
    .transform((value) =>
      value instanceof Date ? value.toISOString() : value,
    ),
});

/** Validated public response bodies shared by API producers and browser clients. */
export const apiErrorResponseSchema = z.object({ error: z.string() });
export const tutorChatConfigResponseSchema = z.object({
  provider: z.enum(['mock', 'gemini', 'anthropic', 'siwc']),
  bridgeConfigured: z.boolean(),
  providerInfo: z.string().nullable(),
});
export const tutorThreadsResponseSchema = z.object({
  threads: z.array(threadChoiceSchema),
});
export const tutorThreadResponseSchema = z.object({
  thread: z.object({
    id: uuidSchema,
    course: z.string(),
    topicId: z.string(),
    mode: z.string(),
  }),
  turns: z.array(
    z.object({ role: z.enum(['user', 'assistant']), content: z.string() }),
  ),
});
export const attemptResponseSchema = z.object({
  ok: z.literal(true),
  status: z.enum(['not_started', 'in_progress', 'mastered']),
  review: z.enum(['created', 'scheduled', 'ignored']),
  correct: z.boolean().nullable(),
  reveal: revealSchema,
  attemptId: uuidSchema,
});
export const frqGradeResponseSchema = z.object({
  grade: frqGradeSchema.optional(),
  answerTruncated: z.boolean().optional(),
  error: z.string().optional(),
});
export const mockExamStartResponseSchema = z.object({
  id: uuidSchema,
  resumed: z.boolean(),
});
export const mockExamSubmitResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('advanced'),
    ok: z.literal(true),
    submitted: z.literal(false),
    section: z.enum(['mcq', 'frq']),
    partIndex: z.number().int().nonnegative(),
    deadlineAt: z.union([z.string(), z.date(), z.null()]).optional(),
  }),
  z.object({
    status: z.literal('submitted'),
    ok: z.literal(true),
    submitted: z.literal(true),
  }),
  z.object({
    status: z.literal('error'),
    ok: z.literal(false),
    error: z.string(),
    submitted: z.boolean().optional(),
    section: z.enum(['mcq', 'frq']).optional(),
    partIndex: z.number().int().nonnegative().optional(),
    deadlineAt: z.union([z.string(), z.date(), z.null()]).optional(),
  }),
]);
export const videoMetadataResponseSchema = z.object({
  title: z.string().optional(),
  author_name: z.string().optional(),
});
export const backupResponseSchema = z.object({
  ok: z.boolean(),
  name: z.string(),
  retained: z.number(),
});
const courseSchema = z.string().regex(/^[a-z0-9-]+$/);
const topicSchema = z.string().regex(/^\d+\.\d+$/);
const questionIdSchema = z.string().regex(/^[a-z0-9-]+-\d+\.\d+-q\d+$/);

export const attemptRequestSchema = z.object({
  course: courseSchema,
  topicId: topicSchema,
  questionId: questionIdSchema,
  answer: z.string(),
});

export const tutorChatRequestSchema = z
  .object({
    course: courseSchema,
    topicId: topicSchema,
    mode: z.enum(['explain', 'quiz', 'walkthrough', 'check_frq', 'teach_back']),
    message: z.string().trim().min(1).max(4_000),
    threadId: z
      .union([uuidSchema, z.literal(''), z.null()])
      .optional()
      .transform((value) => value || undefined),
  })
  .strict();

export const mockExamCreateRequestSchema = z
  .object({
    course: courseSchema,
    kind: z.enum(['mock', 'unit', 'challenge']).default('mock'),
    unit: z.number().int().positive().optional(),
    length: z.enum(['full', 'half']).default('full'),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'unit' && value.unit === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['unit'],
        message: 'Unit is required',
      });
    }
    if (value.kind !== 'unit' && value.unit !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['unit'],
        message: 'Unit is only valid for unit tests',
      });
    }
  });

export const mockAnswerRequestSchema = z.object({
  questionId: questionIdSchema,
  answer: z.string().max(20_000),
  sequence: z.number().int().nonnegative().max(2_147_483_647),
});
export const mockExamFlagRequestSchema = z
  .object({ questionId: questionIdSchema, flagged: z.boolean() })
  .strict();
export const mockExamSubmitRequestSchema = z
  .object({
    section: z.enum(['mcq', 'frq']).optional(),
    partIndex: z.number().int().nonnegative(),
  })
  .strict();
export const mockExamGradeRetryRequestSchema = z
  .object({ questionId: z.string().min(1).max(200) })
  .strict();
export const emptyRequestSchema = z.object({}).strict();
export const frqGradeRequestSchema = z.object({ attemptId: uuidSchema });
export const flashcardRateRequestSchema = z.object({
  course: courseSchema,
  cardId: z.string().min(1).max(200),
  rating: z.enum(['again', 'good']),
});
export const flagRequestSchema = z
  .object({
    course: z.string().min(1).max(200),
    topicId: topicSchema.max(200),
    questionId: z.string().min(1).max(200).optional(),
    youtubeId: z.string().min(1).max(200).optional(),
    reason: z.string().trim().min(1).max(2_000),
  })
  .refine((value) => Boolean(value.questionId || value.youtubeId));
export const resolveFlagRequestSchema = z.object({ flagId: uuidSchema });
export const advanceReviewRequestSchema = z.object({
  days: z.number().int().positive().max(3650).optional(),
});
