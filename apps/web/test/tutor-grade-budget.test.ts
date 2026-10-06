import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import * as dbModule from '@ayc/db';
import { ensureUser, getDb, schema } from '@ayc/db';
import { gradeFrq } from '@/lib/grading';
import { findTool } from '../src/lib/tutor/tool-registry';

vi.mock('@/lib/grading', () => ({
  gradeFrq: vi.fn(async () => {
    throw new Error('grader unavailable');
  }),
}));

vi.mock('@ayc/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ayc/db')>();
  return {
    ...actual,
    saveFrqGrade: vi.fn(
      (
        input: Parameters<typeof actual.saveFrqGrade>[0],
        database?: Parameters<typeof actual.saveFrqGrade>[1],
      ) => actual.saveFrqGrade(input, database),
    ),
  };
});

let userId = '';

afterEach(async () => {
  vi.restoreAllMocks();
  if (!userId) return;
  const db = await getDb();
  await db.delete(schema.frqGrades).where(eq(schema.frqGrades.userId, userId));
  await db.delete(schema.attempts).where(eq(schema.attempts.userId, userId));
  await db
    .delete(schema.aiUsageBudgets)
    .where(eq(schema.aiUsageBudgets.userId, userId));
  await db.delete(schema.users).where(eq(schema.users.id, userId));
  userId = '';
});

describe('tutor FRQ grading budget', () => {
  it('refunds a reservation when grading fails', async () => {
    userId = (
      await ensureUser(`tutor-grade-refund-${crypto.randomUUID()}@test`)
    ).id;
    const answer = 'The study used random assignment.';
    const result = JSON.parse(
      await findTool('grade_frq')!.run(
        { questionId: 'psychology-1.1-q09', studentAnswer: answer },
        {
          userId,
          course: 'psychology',
          topicId: '1.1',
          latestUserMessage: answer,
        },
      ),
    );
    expect(result.error).toMatch(/could not be graded and saved/);
    expect(
      (await (await getDb()).select().from(schema.aiUsageBudgets)).find(
        (budget) => budget.userId === userId && budget.kind === 'grade',
      )?.used,
    ).toBe(0);
  });

  it('keeps the reservation when code throws after the grade was saved', async () => {
    userId = (await ensureUser(`tutor-grade-saved-${crypto.randomUUID()}@test`))
      .id;
    const answer = 'The study used random assignment.';
    vi.mocked(gradeFrq).mockResolvedValue({
      criteria: [{ awarded: 0, max: 1, feedback: 'Add more detail.' }],
      total: 0,
      max: 1,
      summary: 'A short response.',
      model: 'mock',
    });
    const saveGrade = vi.mocked(dbModule.saveFrqGrade).getMockImplementation()!;
    vi.mocked(dbModule.saveFrqGrade).mockImplementation(async (...args) => {
      const saved = await saveGrade(...args);
      return new Proxy(saved, {
        get(target, property, receiver) {
          if (property === 'max') throw new Error('post-save failure');
          return Reflect.get(target, property, receiver);
        },
      });
    });

    const result = JSON.parse(
      await findTool('grade_frq')!.run(
        { questionId: 'psychology-1.1-q09', studentAnswer: answer },
        {
          userId,
          course: 'psychology',
          topicId: '1.1',
          latestUserMessage: answer,
        },
      ),
    );

    expect(result.error).toMatch(/could not be graded and saved/);
    const db = await getDb();
    expect(
      (await db.select().from(schema.aiUsageBudgets)).find(
        (budget) => budget.userId === userId && budget.kind === 'grade',
      )?.used,
    ).toBe(1);
    expect(
      (await db.select().from(schema.frqGrades)).some(
        (grade) => grade.userId === userId,
      ),
    ).toBe(true);
  });
});
