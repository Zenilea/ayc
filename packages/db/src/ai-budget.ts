import { sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';

export type AiBudgetKind = 'grade' | 'tutor';

export const DAILY_CAPS: Readonly<Record<AiBudgetKind, number>> = {
  grade: 40,
  tutor: 200,
};

/** Reserve model work in the same rolling 24-hour window used by the old grade cap. */
export async function reserveAiBudget(
  userId: string,
  kind: AiBudgetKind,
  amount = 1,
  now = new Date(),
  database?: AycDb,
): Promise<boolean> {
  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('AI budget reservations must be a positive integer.');
  }
  const cap = DAILY_CAPS[kind];
  if (amount > cap) return false;
  const db = database ?? (await getDb());
  const rows = await db.execute<{ used: number }>(sql`
    INSERT INTO ai_usage_budgets (user_id, kind, window_started_at, used)
    VALUES (${userId}, ${kind}, ${now}, ${amount})
    ON CONFLICT (user_id, kind) DO UPDATE
      SET window_started_at = CASE
            WHEN ai_usage_budgets.window_started_at <= ${now}::timestamptz - interval '24 hours'
              THEN ${now}
            ELSE ai_usage_budgets.window_started_at
          END,
          used = CASE
            WHEN ai_usage_budgets.window_started_at <= ${now}::timestamptz - interval '24 hours'
              THEN ${amount}
            ELSE ai_usage_budgets.used + ${amount}
          END
      WHERE ai_usage_budgets.window_started_at <= ${now}::timestamptz - interval '24 hours'
         OR ai_usage_budgets.used + ${amount} <= ${cap}
    RETURNING used
  `);
  return rows.rows.length === 1;
}
