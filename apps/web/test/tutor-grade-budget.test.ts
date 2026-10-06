import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { ensureUser, getDb, schema } from '@ayc/db';
import { findTool } from '../src/lib/tutor/tool-registry';

vi.mock('@/lib/grading', () => ({
  gradeFrq: vi.fn(async () => {
    throw new Error('grader unavailable');
  }),
}));

let userId = '';

afterEach(async () => {
  if (!userId) return;
  const db = await getDb();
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
        (budget) => budget.userId === userId,
      )?.used,
    ).toBe(0);
  });
});
