import { z } from 'zod';

export const UnitSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  examWeight: z.string().optional(),
});
/** A real calendar date written YYYY-MM-DD; "2027-02-30" must fail rather than roll over. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((value) => {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}, 'Not a real calendar date');
export const ExamSchema = z.object({
  date: isoDate,
  session: z.enum(['morning', 'afternoon']),
  sourceUrl: z.string().url(),
});
export const MockExamSchema = z.object({ mcqCount: z.number().int().positive(), minutes: z.number().int().positive(), sourceUrl: z.string().url() });
export const CourseSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  accent: z.enum(['teal', 'green', 'indigo', 'coral']),
  exam: ExamSchema,
  mockExam: MockExamSchema,
  units: z.array(UnitSchema),
});
export const TopicSchema = z.object({
  id: z.string().regex(/^\d+\.\d+$/),
  title: z.string().min(1),
  objectives: z.array(z.string()),
  cedUrl: z.string().url(),
  keyIdeas: z.array(z.string()),
  videos: z.array(z.object({ youtubeId: z.string(), startSeconds: z.number().nonnegative().optional() })),
  practice: z.object({ official: z.array(z.object({ label: z.string(), url: z.string().url() })), bank: z.string().optional() }),
});
export const QuestionSchema = z.object({
  id: z.string().min(1), topicId: z.string().regex(/^\d+\.\d+$/), kind: z.enum(['mcq', 'frq']), stem: z.string().min(1),
  options: z.array(z.object({ key: z.string(), text: z.string(), rationale: z.string() })).optional(),
  answer: z.string().optional(), rubric: z.array(z.object({ points: z.number(), criterion: z.string() })).optional(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]), source: z.enum(['generated', 'official-link']),
});
export type Course = z.infer<typeof CourseSchema>;
export type Exam = z.infer<typeof ExamSchema>;
export type MockExam = z.infer<typeof MockExamSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Question = z.infer<typeof QuestionSchema>;
