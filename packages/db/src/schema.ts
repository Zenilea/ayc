import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  text,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './schema-core.js';

export * from './schema-core.js';
export * from './schema-study.js';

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
