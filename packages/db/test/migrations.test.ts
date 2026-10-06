import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile, cp } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const migrationsFolder = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../migrations',
);

describe('migrations applied to a fresh database', () => {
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
         where table_name = 'mock_exams' and column_name in ('question_ids', 'answers', 'deadline_at', 'flags') order by column_name`);
      expect(examColumns.rows).toEqual([
        { column_name: 'answers', data_type: 'jsonb' },
        { column_name: 'deadline_at', data_type: 'timestamp with time zone' },
        { column_name: 'flags', data_type: 'jsonb' },
        { column_name: 'question_ids', data_type: 'jsonb' },
      ]);
      const openExamIndex = await client.query<{ indexname: string }>(`
        select indexname from pg_indexes where tablename = 'mock_exams' and indexname = 'mock_exams_one_open_per_scope'`);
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
