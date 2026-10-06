import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  smallint,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  text,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
export const progressStatus = pgEnum('progress_status', [
  'not_started',
  'in_progress',
  'mastered',
]);
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const aiUsageBudgets = pgTable(
  'ai_usage_budgets',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    windowStartedAt: timestamp('window_started_at', {
      withTimezone: true,
    }).notNull(),
    used: integer('used').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.kind] }),
    check(
      'ai_usage_budgets_kind_check',
      sql`${table.kind} in ('grade', 'tutor')`,
    ),
    check('ai_usage_budgets_used_check', sql`${table.used} >= 0`),
  ],
);
export const topicProgress = pgTable(
  'topic_progress',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    status: progressStatus('status').notNull().default('not_started'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.course, table.topicId] }),
  ],
);
export const attempts = pgTable(
  'attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    questionId: text('question_id').notNull(),
    answer: jsonb('answer').notNull(),
    correct: boolean('correct'),
    source: text('source').notNull().default('practice'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'attempts_source_check',
      sql`${table.source} in ('practice', 'tutor')`,
    ),
  ],
);
export const curationQueue = pgTable(
  'curation_queue',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    kind: text('kind').notNull().default('video'),
    payload: jsonb('payload')
      .$type<{
        youtubeId: string;
        startSeconds?: number;
        channelHint?: string;
        source: 'api' | 'playlist' | 'manual';
        note?: string;
        query?: string;
      }>()
      .notNull(),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedBy: text('decided_by'),
  },
  (table) => [
    check('curation_queue_kind_check', sql`${table.kind} in ('video')`),
    check(
      'curation_queue_status_check',
      sql`${table.status} in ('pending', 'approved', 'rejected')`,
    ),
    uniqueIndex('curation_queue_course_topic_kind_youtube_unique').on(
      table.course,
      table.topicId,
      table.kind,
      sql`(${table.payload}->>'youtubeId')`,
    ),
    index('curation_queue_status_course_idx').on(table.status, table.course),
  ],
);
export const contentFlags = pgTable(
  'content_flags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    questionId: text('question_id'),
    youtubeId: text('youtube_id'),
    reason: text('reason').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('content_flags_unresolved_video_idx').on(
      table.course,
      table.topicId,
      table.youtubeId,
      table.resolvedAt,
    ),
  ],
);

export const tutorThreads = pgTable(
  'tutor_threads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    mode: text('mode').notNull().default('explain'),
    title: text('title'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'tutor_threads_mode_check',
      sql`${table.mode} in ('explain', 'quiz', 'walkthrough', 'check_frq', 'teach_back')`,
    ),
    index('tutor_threads_user_updated_idx').on(table.userId, table.updatedAt),
  ],
);
export const tutorMessages = pgTable(
  'tutor_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => tutorThreads.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    toolCalls: jsonb('tool_calls'),
    toolResults: jsonb('tool_results'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'tutor_messages_role_check',
      sql`${table.role} in ('user', 'assistant', 'tool')`,
    ),
    index('tutor_messages_thread_created_idx').on(
      table.threadId,
      table.createdAt,
    ),
  ],
);
export const misconceptions = pgTable(
  'misconceptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    note: text('note').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('misconceptions_user_topic_idx').on(
      table.userId,
      table.course,
      table.topicId,
    ),
  ],
);

export const reviewCards = pgTable(
  'review_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    course: text('course').notNull(),
    topicId: text('topic_id').notNull(),
    questionId: text('question_id').notNull(),
    state: text('state').notNull().default('new'),
    stability: doublePrecision('stability').notNull().default(1),
    difficulty: doublePrecision('difficulty').notNull().default(5),
    reps: integer('reps').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    dueAt: timestamp('due_at', { withTimezone: true }),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'review_cards_state_check',
      sql`${table.state} in ('new', 'learning', 'review', 'relearning')`,
    ),
    check(
      'review_cards_difficulty_check',
      sql`${table.difficulty} >= 1 and ${table.difficulty} <= 10`,
    ),
    check('review_cards_stability_check', sql`${table.stability} >= 1`),
    uniqueIndex('review_cards_user_question_unique').on(
      table.userId,
      table.questionId,
    ),
    index('review_cards_due_idx').on(table.userId, table.dueAt),
  ],
);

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
      sql`(${table.kind} = 'unit' and ${table.unit} is not null) or (${table.kind} <> 'unit' and ${table.unit} is null)`,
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
