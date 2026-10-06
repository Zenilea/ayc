import { sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';

export type AiBudgetKind = 'grade' | 'tutor';

export const DAILY_CAPS: Readonly<Record<AiBudgetKind, number>> = {
  grade: 40,
  tutor: 200,
};

export const AI_BUDGET_LIMIT_MESSAGES: Readonly<Record<AiBudgetKind, string>> =
  {
    grade:
      'Daily grading limit reached. It resets 24 hours after your first grading request.',
    tutor:
      'Daily tutor limit reached. It resets 24 hours after your first tutor request.',
  };

/** Each budget window starts at its first reservation and resets 24 hours later. */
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
