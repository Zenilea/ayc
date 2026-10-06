import { afterEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import {
  getDb,
  ensureUser,
  schema,
  createMockExam,
  advanceMockExamPart,
  activeMockExam,
  saveMockExamScore,
  listMockExams,
  setMockExamFlag,
  startFrqSection,
  claimFrqMockGradeRetry,
  finishLockedMockExam,
  saveFrqMockGrade,
} from '../src/index.js';
import { eq, sql } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.frqGrades);
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.mockExams);
  await db.delete(schema.users);
});
describe('PGlite database', () => {
  it('migrates and reuses the same module singleton', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const first = await getDb();
    expect(await getDb()).toBe(first);
    expect(await first.select().from(schema.users)).toEqual([]);
    const tables = await first.execute(
      sql`select tablename from pg_tables where schemaname = 'public'`,
    );
    expect(tables.rows.map((row) => row.tablename).sort()).toEqual([
      'ai_usage_budgets',
      'attempts',
      'content_flags',
      'curation_queue',
      'flashcard_progress',
      'frq_grades',
      'misconceptions',
      'mock_exams',
      'review_cards',
      'topic_progress',
      'tutor_messages',
      'tutor_threads',
      'users',
    ]);
  });
  it('ensures users idempotently and inserts attempts', async () => {
    const user = await ensureUser('dev@local');
    expect(await ensureUser('dev@local')).toMatchObject({ id: user.id });
    const db = await getDb();
    const [attempt] = await db
      .insert(schema.attempts)
      .values({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: 'q1',
        answer: { choice: 'A' },
      })
      .returning();
    expect(attempt?.questionId).toBe('q1');
  });

  it('stores untimed kind and unit, scopes open tests, and leaves their deadline unset', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const user = await ensureUser('practice-tests@local');
    const unitTest = await createMockExam({
      userId: user.id,
      course: 'biology',
      kind: 'unit',
      unit: 1,
      length: 'full',
      questionIds: ['q1'],
      minutes: null,
    });
    expect(unitTest).toMatchObject({ kind: 'unit', unit: 1, deadlineAt: null });
    await expect(
      createMockExam({
        userId: user.id,
        course: 'biology',
        kind: 'unit',
        unit: 1,
        length: 'full',
        questionIds: ['q2'],
        minutes: null,
      }),
    ).rejects.toThrow();
    const challenge = await createMockExam({
      userId: user.id,
      course: 'biology',
      kind: 'challenge',
      length: 'full',
      questionIds: ['q3'],
      minutes: null,
    });
    const anotherUnit = await createMockExam({
      userId: user.id,
      course: 'biology',
      kind: 'unit',
      unit: 2,
      length: 'full',
      questionIds: ['q4'],
      minutes: null,
    });
    expect(
      (
        await activeMockExam(user.id, 'biology', undefined, {
          kind: 'unit',
          unit: 1,
        })
      )?.id,
    ).toBe(unitTest.id);
    expect(
      (
        await activeMockExam(user.id, 'biology', undefined, {
          kind: 'challenge',
        })
      )?.id,
    ).toBe(challenge.id);
    expect(
      (
        await activeMockExam(user.id, 'biology', undefined, {
          kind: 'unit',
          unit: 2,
        })
      )?.id,
    ).toBe(anotherUnit.id);
    await saveMockExamScore(user.id, unitTest.id, 1);
    const mocks = await createMockExam({
      userId: user.id,
      course: 'biology',
      kind: 'mock',
      length: 'half',
      questionIds: ['q5'],
      minutes: 30,
    });
    const filtered = await listMockExams(user.id, 'biology', undefined, 'mock');
    expect(filtered.map((exam) => exam.id)).toEqual([mocks.id]);
  });

  it('saves and removes mock exam flags while the exam is open', async () => {
    const user = await ensureUser('mock-flags@local');
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'half',
      questionIds: ['biology-1.1-q01', 'biology-1.1-q02'],
      minutes: 30,
    });

    const flagged = await setMockExamFlag(
      user.id,
      exam.id,
      'biology-1.1-q01',
      true,
    );
    expect(flagged?.flags).toEqual(['biology-1.1-q01']);
    const updated = await setMockExamFlag(
      user.id,
      exam.id,
      'biology-1.1-q01',
      false,
    );
    expect(updated?.flags).toEqual([]);
  });

  it('advances one persisted mock part at a time and starts its deadline', async () => {
    const user = await ensureUser('mock-parts@local');
    const exam = await createMockExam({
      userId: user.id,
      course: 'calculus-bc',
      length: 'half',
      questionIds: ['calculus-bc-6.1-q01', 'calculus-bc-6.1-q02'],
      frqQuestionIds: ['calculus-bc-6.1-q03'],
      minutes: 31,
      examPlan: [
        {
          section: 'mcq',
          id: 'part-a',
          minutes: 31,
          questionIds: ['calculus-bc-6.1-q01'],
        },
        {
          section: 'mcq',
          id: 'part-b',
          minutes: 19,
          questionIds: ['calculus-bc-6.1-q02'],
        },
        {
          section: 'frq',
          id: 'part-a',
          minutes: 15,
          questionIds: ['calculus-bc-6.1-q03'],
        },
      ],
    });
    const next = await advanceMockExamPart(exam);
    expect(next).toMatchObject({ partIndex: 1, section: 'mcq' });
    expect(next?.deadlineAt?.getTime()).toBeGreaterThan(Date.now());
    const frq = await advanceMockExamPart(next!);
    expect(frq).toMatchObject({ partIndex: 2, section: 'frq' });
    expect(frq?.frqDeadlineAt).toBeInstanceOf(Date);
    expect(await advanceMockExamPart(frq!)).toBeUndefined();
  });

  it('claims a submitted FRQ that has no grade entry yet', async () => {
    const db = await getDb();
    const user = await ensureUser('missing-frq-grade@local');
    const questionId = 'biology-frq-1';
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'half',
      questionIds: ['biology-1.1-q01'],
      frqQuestionIds: [questionId],
      minutes: 30,
      frqMinutes: 45,
    });
    await startFrqSection(user.id, exam.id);
    await db
      .update(schema.mockExams)
      .set({ submittedAt: new Date() })
      .where(eq(schema.mockExams.id, exam.id));

    const claimed = await claimFrqMockGradeRetry(
      user.id,
      exam.id,
      questionId,
      new Date('2026-10-05T12:00:00.000Z'),
    );

    expect(claimed?.frqGrades[questionId]).toMatchObject({
      status: 'pending',
      pendingAt: '2026-10-05T12:00:00.000Z',
    });
    expect(
      await claimFrqMockGradeRetry(
        user.id,
        exam.id,
        questionId,
        new Date('2026-10-05T12:00:01.000Z'),
      ),
    ).toBeUndefined();
  });

  it('does not let a stale grader overwrite a newer retry claim', async () => {
    const user = await ensureUser('stale-frq-worker@local');
    const questionId = 'biology-frq-stale';
    const exam = await createMockExam({
      userId: user.id,
      course: 'biology',
      length: 'full',
      questionIds: [],
      frqQuestionIds: [questionId],
      minutes: null,
    });
    const staleAt = new Date(Date.now() - 5 * 60_000).toISOString();
    await finishLockedMockExam(
      user.id,
      exam.id,
      0,
      [questionId],
      staleAt,
      await getDb(),
    );
    const retryAt = new Date();
    const claimed = await claimFrqMockGradeRetry(
      user.id,
      exam.id,
      questionId,
      retryAt,
    );

    const staleWrite = await saveFrqMockGrade(
      user.id,
      exam.id,
      questionId,
      staleAt,
      {
        status: 'graded',
        criteria: [],
        total: 0,
        max: 0,
        summary: 'Old result.',
        model: 'stale',
      },
    );

    expect(staleWrite).toBeUndefined();
    expect(claimed?.frqGrades[questionId]).toMatchObject({
      status: 'pending',
      pendingAt: retryAt.toISOString(),
    });
  });

  it('applies curation migration to a database already at migration 0001', async () => {
    const client = new PGlite();
    const first = await readFile(
      fileURLToPath(new URL('../migrations/0001_init.sql', import.meta.url)),
      'utf8',
    );
    const second = await readFile(
      fileURLToPath(
        new URL('../migrations/0002_curation.sql', import.meta.url),
      ),
      'utf8',
    );
    for (const statement of first
      .split('--> statement-breakpoint')
      .map((part) => part.trim())
      .filter(Boolean))
      await client.exec(statement);
    for (const statement of second
      .split('--> statement-breakpoint')
      .map((part) => part.trim())
      .filter(Boolean))
      await client.exec(statement);
    const tables = await client.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public'`,
    );
    expect(tables.rows.map((row) => row.tablename)).toContain('curation_queue');
    expect(tables.rows.map((row) => row.tablename)).toContain('content_flags');
    await client.close();
  });
});
