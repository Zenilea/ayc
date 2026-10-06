import {
  boolean,
  check,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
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
