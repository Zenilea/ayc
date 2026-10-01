import { z } from 'zod';

export const UnitSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().min(1),
  examWeight: z.string().optional(),
});
export const CourseSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  accent: z.enum(['teal', 'green', 'indigo', 'coral']),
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
export type Unit = z.infer<typeof UnitSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Question = z.infer<typeof QuestionSchema>;
