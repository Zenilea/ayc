import { z } from '@ayc/content';

export const uuidSchema = z.string().uuid();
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
  sequence: z.number().int().nonnegative().max(2_147_483_647).optional(),
});
export const mockExamFlagRequestSchema = z
  .object({ questionId: questionIdSchema, flagged: z.boolean() })
  .strict();
export const mockExamSubmitRequestSchema = z
  .object({ section: z.enum(['mcq', 'frq']).optional() })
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
