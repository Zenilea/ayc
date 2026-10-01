import { afterEach, describe, expect, it } from 'vitest';
import { getDb, ensureUser, schema } from '../src/index.js';
import { sql } from 'drizzle-orm';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.users);
});
describe('PGlite database', () => {
  it('migrates and reuses the same module singleton', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const first = await getDb();
    expect(await getDb()).toBe(first);
    expect(await first.select().from(schema.users)).toEqual([]);
    const tables = await first.execute(sql`select tablename from pg_tables where schemaname = 'public'`);
    expect(tables.rows.map((row) => row.tablename).sort()).toEqual(['attempts', 'topic_progress', 'users']);
  });
  it('ensures users idempotently and inserts attempts', async () => {
    const user = await ensureUser('dev@local');
    expect(await ensureUser('dev@local')).toMatchObject({ id: user.id });
    const db = await getDb();
    const [attempt] = await db.insert(schema.attempts).values({userId:user.id,course:'biology',topicId:'1.1',questionId:'q1',answer:{choice:'A'}}).returning();
    expect(attempt?.questionId).toBe('q1');
  });
});
