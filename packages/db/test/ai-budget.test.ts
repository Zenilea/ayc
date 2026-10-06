import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ensureUser,
  getDb,
  refundAiBudget,
  reserveAiBudget,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.users);
});

describe('AI usage budget', () => {
  it('atomically refuses reservations beyond the shared grade cap', async () => {
    const user = await ensureUser(`budget-${crypto.randomUUID()}@local`);
    const now = new Date('2026-10-06T12:00:00.000Z');
    const results = await Promise.all(
      Array.from({ length: 41 }, () =>
        reserveAiBudget(user.id, 'grade', 1, now),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(40);
    expect(results.filter((reserved) => !reserved)).toHaveLength(1);
  });

  it('keeps separate caps and resets a rolling window after 24 hours', async () => {
    const user = await ensureUser(`budget-window-${crypto.randomUUID()}@local`);
    const now = new Date('2026-10-06T12:00:00.000Z');
    expect(await reserveAiBudget(user.id, 'tutor', 200, now)).toBe(true);
    expect(await reserveAiBudget(user.id, 'tutor', 1, now)).toBe(false);
    expect(
      await reserveAiBudget(
        user.id,
        'tutor',
        1,
        new Date(now.getTime() + 24 * 60 * 60 * 1000 + 1),
      ),
    ).toBe(true);
  });

  it('refunds within the reservation window and ignores reservations after rollover', async () => {
    const user = await ensureUser(`budget-refund-${crypto.randomUUID()}@local`);
    const started = new Date('2026-10-06T12:00:00.000Z');
    expect(await reserveAiBudget(user.id, 'grade', 3, started)).toBe(true);
    await refundAiBudget(
      user.id,
      'grade',
      1,
      new Date(started.getTime() + 60_000),
    );
    const [afterRefund] = await (
      await getDb()
    )
      .select()
      .from(schema.aiUsageBudgets)
      .where(eq(schema.aiUsageBudgets.userId, user.id));
    expect(afterRefund?.used).toBe(2);
    const nextWindow = new Date(started.getTime() + 24 * 60 * 60 * 1000 + 1);
    await refundAiBudget(user.id, 'grade', 2, nextWindow);
    const [afterRolloverRefund] = await (
      await getDb()
    )
      .select()
      .from(schema.aiUsageBudgets)
      .where(eq(schema.aiUsageBudgets.userId, user.id));
    expect(afterRolloverRefund?.used).toBe(2);
    expect(await reserveAiBudget(user.id, 'grade', 1, nextWindow)).toBe(true);
    const [newWindow] = await (
      await getDb()
    )
      .select()
      .from(schema.aiUsageBudgets)
      .where(eq(schema.aiUsageBudgets.userId, user.id));
    expect(newWindow?.used).toBe(1);
  });
});
