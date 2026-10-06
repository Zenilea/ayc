import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  timestamp,
  uniqueIndex,
  uuid,
  text,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { attempts, users } from './schema-core.js';

export type MockExamKind = 'mock' | 'unit' | 'challenge';
export type FrqMockGrade =
  | { status: 'pending'; pendingAt: string }
  | {
      status: 'graded';
      criteria: Array<{ awarded: number; max: number; feedback: string }>;
      total: number;
      max: number;
      summary: string;
      model: string;
      answerStatus?: 'unanswered';
    }
  | { status: 'failed'; error: string };
export type FrqMockGradeResult = Exclude<FrqMockGrade, { status: 'pending' }>;

export const mockExams = pgTable(
  'mock_exams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    kind: text('kind').$type<MockExamKind>().notNull().default('mock'),
    unit: integer('unit'),
    length: text('length').notNull(),
    questionIds: jsonb('question_ids').$type<string[]>().notNull(),
    answers: jsonb('answers')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    answerSequences: jsonb('answer_sequences')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    section: text('section').$type<'mcq' | 'frq'>().notNull().default('mcq'),
    partIndex: integer('part_index').notNull().default(0),
    examPlan: jsonb('exam_plan').$type<Array<{
      section: 'mcq' | 'frq';
      id: string;
      minutes: number;
      questionIds: string[];
    }> | null>(),
    frqQuestionIds: jsonb('frq_question_ids')
      .$type<string[]>()
      .notNull()
      .default([]),
    frqAnswers: jsonb('frq_answers')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    frqAnswerSequences: jsonb('frq_answer_sequences')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    frqDeadlineAt: timestamp('frq_deadline_at', { withTimezone: true }),
    frqMinutes: integer('frq_minutes'),
    frqGrades: jsonb('frq_grades')
      .$type<Record<string, FrqMockGrade>>()
      .notNull()
      .default({}),
    flags: jsonb('flags').$type<string[]>().notNull().default([]),
    startedAt: timestamp('started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    correct: integer('correct'),
    total: integer('total').notNull(),
  },
  (table) => [
    check('mock_exams_length_check', sql`${table.length} in ('full', 'half')`),
    check(
      'mock_exams_kind_check',
      sql`${table.kind} in ('mock', 'unit', 'challenge')`,
    ),
    check(
      'mock_exams_kind_unit_check',
      sql`(${table.kind} = 'unit' and ${table.unit} is not null) or
        (${table.kind} <> 'unit' and ${table.unit} is null)`,
    ),
    index('mock_exams_user_course_started_idx').on(
      table.userId,
      table.course,
      table.startedAt,
    ),
    uniqueIndex('mock_exams_one_open_per_scope')
      .on(
        table.userId,
        table.course,
        table.kind,
        sql`coalesce(${table.unit}, -1)`,
      )
      .where(sql`${table.submittedAt} is null`),
  ],
);
export type MockExam = typeof mockExams.$inferSelect;
export const frqGrades = pgTable(
  'frq_grades',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attemptId: uuid('attempt_id')
      .notNull()
      .unique()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    model: text('model').notNull(),
    criteria: jsonb('criteria')
      .$type<Array<{ awarded: number; max: number; feedback: string }>>()
      .notNull(),
    total: integer('total').notNull(),
    max: integer('max').notNull(),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('frq_grades_user_created_idx').on(table.userId, table.createdAt),
  ],
);
export const flashcardProgress = pgTable(
  'flashcard_progress',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    cardId: text('card_id').notNull(),
    box: smallint('box').notNull().default(1),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
    firstReviewedAt: timestamp('first_reviewed_at', {
      withTimezone: true,
    }).notNull(),
    lapses: integer('lapses').notNull().default(0),
  },
  (table) => [
    check('flashcard_progress_box_check', sql`${table.box} between 1 and 5`),
    primaryKey({ columns: [table.userId, table.course, table.cardId] }),
    index('flashcard_progress_user_course_due_idx').on(
      table.userId,
      table.course,
      table.dueAt,
    ),
  ],
);
