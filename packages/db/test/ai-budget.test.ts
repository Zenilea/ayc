import { afterEach, describe, expect, it } from 'vitest';
import { ensureUser, getDb, reserveAiBudget, schema } from '../src/index.js';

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
});
