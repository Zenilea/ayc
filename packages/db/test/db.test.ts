import { afterEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { getDb, ensureUser, schema } from '../src/index.js';
import { sql } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.frqGrades);
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});
describe('PGlite database', () => {
  it('migrates and reuses the same module singleton', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const first = await getDb();
    expect(await getDb()).toBe(first);
    expect(await first.select().from(schema.users)).toEqual([]);
    const tables = await first.execute(sql`select tablename from pg_tables where schemaname = 'public'`);
    expect(tables.rows.map((row) => row.tablename).sort()).toEqual([
      'attempts', 'content_flags', 'curation_queue', 'flashcard_progress', 'frq_grades', 'misconceptions', 'mock_exams', 'review_cards', 'topic_progress', 'tutor_messages', 'tutor_threads', 'users',
    ]);
  });
  it('ensures users idempotently and inserts attempts', async () => {
    const user = await ensureUser('dev@local');
    expect(await ensureUser('dev@local')).toMatchObject({ id: user.id });
    const db = await getDb();
    const [attempt] = await db.insert(schema.attempts).values({userId:user.id,course:'biology',topicId:'1.1',questionId:'q1',answer:{choice:'A'}}).returning();
    expect(attempt?.questionId).toBe('q1');
  });

  it('applies curation migration to a database already at migration 0001', async () => {
    const client = new PGlite();
    const first = await readFile(fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url)), 'utf8');
    const second = await readFile(fileURLToPath(new URL('../migrations/0002_curation.sql', import.meta.url)), 'utf8');
    for (const statement of first.split('--> statement-breakpoint').map((part) => part.trim()).filter(Boolean)) await client.exec(statement);
    for (const statement of second.split('--> statement-breakpoint').map((part) => part.trim()).filter(Boolean)) await client.exec(statement);
    const tables = await client.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public'`);
    expect(tables.rows.map((row) => row.tablename)).toContain('curation_queue');
    expect(tables.rows.map((row) => row.tablename)).toContain('content_flags');
    await client.close();
  });
});
