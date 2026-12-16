import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile, cp } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as appDb from '../src/index.js';

const migrationsFolder = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../migrations',
);

describe('migrations applied to a fresh database', () => {
  it('rehearses every migration after 0005 with populated student records', async () => {
    const client = new PGlite();
    const database = drizzle(client, { schema: appDb.schema });
    const temporary = await mkdtemp(path.join(os.tmpdir(), 'ayc-upgrade-'));
    const journalPath = path.join(migrationsFolder, 'meta/_journal.json');
    const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
      entries: unknown[];
    };

    async function migrateThrough(entryCount: number) {
      const folder = path.join(temporary, `through-${entryCount}`);
      await cp(migrationsFolder, folder, { recursive: true });
      const slicedJournal = {
        ...journal,
        entries: journal.entries.slice(0, entryCount),
      };
      await writeFile(
        path.join(folder, 'meta/_journal.json'),
        JSON.stringify(slicedJournal),
      );
      await migrate(database, { migrationsFolder: folder });
    }

    try {
      await migrateThrough(5);
      const [user] = (
        await client.query<{ id: string }>(
          `insert into users (email) values ('upgrade-rehearsal@test') returning id`,
        )
      ).rows;
      const userId = user!.id;
      await client.query(
        `insert into attempts (user_id, course, topic_id, question_id, answer, correct)
         values ($1, 'biology', '1.1', 'biology-1.1-q01', '"B"', false)`,
        [userId],
      );
      await client.query(
        `insert into topic_progress (user_id, course, topic_id, status)
         values ($1, 'biology', '1.1', 'in_progress')`,
        [userId],
      );
      await client.query(
        `insert into review_cards (user_id, course, topic_id, question_id, state, due_at)
         values ($1, 'biology', '1.1', 'biology-1.1-q01', 'learning', now())`,
        [userId],
      );

      await migrateThrough(6);
      await client.query(
        `insert into mock_exams (user_id, course, length, question_ids, total, deadline_at, submitted_at)
         values
           ($1, 'biology', 'half', '["biology-1.1-q01"]', 1, now() + interval '1 hour', null),
           ($1, 'biology', 'half', '["biology-1.1-q02"]', 1, now() - interval '1 hour', now())`,
        [userId],
      );
      const exams = await client.query<{
        id: string;
        submitted_at: Date | null;
      }>(
        `select id, submitted_at from mock_exams order by submitted_at nulls first`,
      );
      const openExamId = exams.rows[0]!.id;
      const submittedExamId = exams.rows[1]!.id;

      await migrateThrough(8);
      await client.query(
        `insert into attempts (user_id, course, topic_id, question_id, answer, correct)
         values
           ($1, 'biology', '1.1', 'biology-1.1-q03', '"response"', false),
           ($1, 'biology', '1.1', 'biology-1.1-q04', '"response"', true)`,
        [userId],
      );
      await client.query(
        `insert into frq_grades (attempt_id, user_id, model, criteria, total, max, summary, created_at)
         select id, user_id, 'test', '[]'::jsonb, 0, 1, 'test',
                now() - case when question_id like '%q03' then interval '2 hours'
                             else interval '30 minutes' end
           from attempts
          where user_id = $1 and question_id in ('biology-1.1-q03', 'biology-1.1-q04')`,
        [userId],
      );
      await client.query(
        `insert into flashcard_progress (user_id, course, card_id, box, due_at, reviewed_at)
         values ($1, 'biology', 'bio-card-1', 2, now(), now())`,
        [userId],
      );
      await migrateThrough(16);
      const originalBackfill = await client.query<{
        window_started_at: Date;
      }>(
        `select window_started_at from ai_usage_budgets where user_id = $1 and kind = 'grade'`,
        [userId],
      );
      expect(
        Math.abs(
          Date.now() - originalBackfill.rows[0]!.window_started_at.getTime(),
        ),
      ).toBeLessThan(5_000);

      await migrateThrough(journal.entries.length);

      const backfilledBudget = await client.query<{
        used: number;
        window_started_at: Date;
      }>(
        `select used, window_started_at from ai_usage_budgets where user_id = $1 and kind = 'grade'`,
        [userId],
      );
      expect(backfilledBudget.rows[0]?.used).toBe(2);
      expect(
        Math.abs(
          Date.now() -
            new Date(backfilledBudget.rows[0]!.window_started_at).getTime() -
            2 * 60 * 60 * 1000,
        ),
      ).toBeLessThan(5_000);

      expect(
        await appDb.attemptsForQuestions(userId, ['biology-1.1-q01'], database),
      ).toHaveLength(1);
      expect(await appDb.courseProgress(userId, 'biology', database)).toEqual({
        started: 1,
        mastered: 0,
      });
      expect(
        await appDb.dueReviewCards(
          userId,
          ['biology-1.1-q01'],
          new Date(),
          10,
          database,
        ),
      ).toHaveLength(1);
      expect(
        await appDb.progressFor(userId, 'biology', ['bio-card-1'], database),
      ).toHaveLength(1);
      expect(
        await appDb.dueCards(userId, 'biology', new Date(), 10, database),
      ).toHaveLength(1);
      expect(
        await appDb.activeMockExam(userId, 'biology', database),
      ).toMatchObject({
        id: openExamId,
        submittedAt: null,
        questionIds: ['biology-1.1-q01'],
      });
      expect(
        await appDb.mockExamById(userId, submittedExamId, database),
      ).toMatchObject({
        id: submittedExamId,
        submittedAt: expect.any(Date),
        questionIds: ['biology-1.1-q02'],
      });
      expect(
        await appDb.listMockExams(userId, 'biology', database),
      ).toHaveLength(2);
    } finally {
      await client.close();
      await rm(temporary, { recursive: true, force: true });
    }
  });

  it('keeps an open 0014 mock usable after adding per-part state', async () => {
    const client = new PGlite();
    const temporary = await mkdtemp(path.join(os.tmpdir(), 'ayc-migrations-'));
    try {
      const journalPath = path.join(migrationsFolder, 'meta/_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: unknown[];
      };
      const beforeParts = path.join(temporary, 'before-parts');
      await cp(migrationsFolder, beforeParts, { recursive: true });
      const priorJournal = {
        ...journal,
        entries: journal.entries.slice(0, 14),
      };
      await writeFile(
        path.join(beforeParts, 'meta/_journal.json'),
        JSON.stringify(priorJournal),
      );
      await migrate(drizzle(client), { migrationsFolder: beforeParts });
      const [user] = await client
        .query<{ id: string }>(
          `insert into users (email) values ('open-mock@test') returning id`,
        )
        .then((result) => result.rows);
      await client.query(
        `insert into mock_exams (user_id, course, length, question_ids, total, deadline_at)
         values ($1, 'calculus-bc', 'full', '["calc-q1"]', 1, now() + interval '1 hour')`,
        [user!.id],
      );
      await migrate(drizzle(client), { migrationsFolder });
      const openExam = await client.query<{
        question_ids: string[];
        section: string;
        part_index: number;
        exam_plan: unknown;
        submitted_at: Date | null;
      }>(
        `select question_ids, section, part_index, exam_plan, submitted_at from mock_exams`,
      );
      expect(openExam.rows[0]).toMatchObject({
        question_ids: ['calc-q1'],
        section: 'mcq',
        part_index: 0,
        exam_plan: null,
        submitted_at: null,
      });
      await client.query(`update mock_exams set submitted_at = now()`);
      expect(
        (await client.query(`select submitted_at from mock_exams`)).rows[0],
      ).toHaveProperty('submitted_at');
    } finally {
      await client.close();
      await rm(temporary, { recursive: true, force: true });
    }
  });
  it('creates unique, user-owned FRQ grades with a user/time index', async () => {
    const client = new PGlite();
    try {
      await migrate(drizzle(client), { migrationsFolder });
      const constraints = await client.query<{
        conname: string;
        target: string;
        confdeltype: string;
      }>(`
        select conname, confrelid::regclass::text as target, confdeltype
          from pg_constraint where conrelid = 'frq_grades'::regclass order by conname`);
      expect(
        constraints.rows.map((row) => [row.target, row.confdeltype]),
      ).toContainEqual(['attempts', 'c']);
      expect(constraints.rows.some((row) => row.target === 'users')).toBe(true);
      const indexes = await client.query<{ indexname: string }>(
        `select indexname from pg_indexes where tablename = 'frq_grades'`,
      );
      expect(indexes.rows.map((row) => row.indexname)).toContain(
        'frq_grades_user_created_idx',
      );
    } finally {
      await client.close();
    }
  });

  it('give review_cards a foreign key to users and double-precision scheduling columns', async () => {
    const client = new PGlite();
    try {
      await migrate(drizzle(client), { migrationsFolder });
      const fk = await client.query<{ conname: string; target: string }>(`
        select conname, confrelid::regclass::text as target
          from pg_constraint
         where conrelid = 'review_cards'::regclass and contype = 'f'`);
      expect(fk.rows).toEqual([
        { conname: 'review_cards_user_id_users_id_fk', target: 'users' },
      ]);

      const columns = await client.query<{
        column_name: string;
        data_type: string;
      }>(`
        select column_name, data_type from information_schema.columns
         where table_name = 'review_cards' and column_name in ('stability', 'difficulty') order by column_name`);
      expect(columns.rows.map((row) => row.data_type)).toEqual([
        'double precision',
        'double precision',
      ]);

      const examColumns = await client.query<{
        column_name: string;
        data_type: string;
      }>(`
        select column_name, data_type from information_schema.columns
         where table_name = 'mock_exams'
           and column_name in ('question_ids', 'answers', 'deadline_at', 'flags')
         order by column_name`);
      expect(examColumns.rows).toEqual([
        { column_name: 'answers', data_type: 'jsonb' },
        { column_name: 'deadline_at', data_type: 'timestamp with time zone' },
        { column_name: 'flags', data_type: 'jsonb' },
        { column_name: 'question_ids', data_type: 'jsonb' },
      ]);
      const openExamIndex = await client.query<{ indexname: string }>(`
        select indexname from pg_indexes
         where tablename = 'mock_exams'
           and indexname = 'mock_exams_one_open_per_scope'`);
      expect(openExamIndex.rows).toEqual([
        { indexname: 'mock_exams_one_open_per_scope' },
      ]);
      const firstReviewedAt = await client.query<{ is_nullable: string }>(`
        select is_nullable from information_schema.columns
         where table_name = 'flashcard_progress' and column_name = 'first_reviewed_at'`);
      expect(firstReviewedAt.rows).toEqual([{ is_nullable: 'NO' }]);

      const attemptSource = await client.query<{
        column_name: string;
        column_default: string | null;
      }>(`
        select column_name, column_default from information_schema.columns
         where table_name = 'attempts' and column_name = 'source'`);
      expect(attemptSource.rows).toEqual([
        { column_name: 'source', column_default: "'practice'::text" },
      ]);

      // The constraint must actually bite, not merely exist.
      await expect(
        client.query(
          `insert into review_cards (user_id, course, topic_id, question_id)
         values (gen_random_uuid(), 'psychology', '1.1', 'q')`,
        ),
      ).rejects.toThrow(/foreign key/i);
    } finally {
      await client.close();
    }
  });
});
