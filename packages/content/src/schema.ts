import { z } from 'zod';

export const UnitSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  examWeight: z.string().optional(),
});
/** A real calendar date written YYYY-MM-DD; "2027-02-30" must fail rather than roll over. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number) as [
      number,
      number,
      number,
    ];
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }, 'Not a real calendar date');
export const ExamSchema = z.object({
  date: isoDate,
  session: z.enum(['morning', 'afternoon']),
  sourceUrl: z.string().url(),
});
export const MockExamSchema = z.object({
  mcqCount: z.number().int().positive(),
  minutes: z.number().int().positive(),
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
});
export const CourseSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  accent: z.enum(['teal', 'green', 'indigo', 'coral']),
  exam: ExamSchema,
  mockExam: MockExamSchema,
  units: z.array(UnitSchema),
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
export const QuestionSchema = z.object({
  id: z.string().min(1),
  topicId: z.string().regex(/^\d+\.\d+$/),
  kind: z.enum(['mcq', 'frq']),
  stem: z.string().min(1),
  options: z
    .array(
      z.object({ key: z.string(), text: z.string(), rationale: z.string() }),
    )
    .optional(),
  answer: z.string().optional(),
  rubric: z
    .array(
      z.object({
        points: z.number(),
        criterion: z.string(),
        scoringNotes: z
          .object({
            acceptable: z.array(z.string().min(1)),
            unacceptable: z.array(z.string().min(1)),
          })
          .optional(),
      }),
    )
    .optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  source: z.enum(['generated', 'official-link']),
});
export type Course = z.infer<typeof CourseSchema>;
export type Exam = z.infer<typeof ExamSchema>;
export type MockExam = z.infer<typeof MockExamSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Question = z.infer<typeof QuestionSchema>;

export type LongestCorrectOptionShare = {
  longestCorrect: number;
  multipleChoice: number;
  share: number;
};

/** Measures how often the keyed answer is uniquely longer than every distractor. */
export function longestCorrectOptionShare(
  questions: Question[],
): LongestCorrectOptionShare {
  const multipleChoice = questions.filter(
    (question) => question.kind === 'mcq',
  );
  const longestCorrect = multipleChoice.filter((question) => {
    const options = question.options ?? [];
    const correct = options.find((option) => option.key === question.answer);
    return (
      correct !== undefined &&
      options.every(
        (option) =>
          option === correct || option.text.length < correct.text.length,
      )
    );
  }).length;
  return {
    longestCorrect,
    multipleChoice: multipleChoice.length,
    share: multipleChoice.length ? longestCorrect / multipleChoice.length : 0,
  };
}

/** Checks the course-wide part of the flashcard ID contract after topic parsing. */
export function assertUniqueFlashcardIds(topics: Topic[]): void {
  const ids = new Set<string>();
  for (const topic of topics)
    for (const card of topic.flashcards ?? []) {
      if (!card.id.startsWith(`${topic.id}-`))
        throw new Error(
          `Flashcard id ${card.id} must start with topic ${topic.id}`,
        );
      if (ids.has(card.id))
        throw new Error(`Duplicate flashcard id ${card.id}`);
      ids.add(card.id);
    }
}
