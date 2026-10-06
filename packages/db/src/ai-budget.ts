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

/** Return a reservation only while the window it belongs to is still open. */
export async function refundAiBudget(
  userId: string,
  kind: AiBudgetKind,
  amount = 1,
  reservedAt = new Date(),
  database?: AycDb,
): Promise<void> {
  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('AI budget refunds must be a positive integer.');
  }
  const db = database ?? (await getDb());
  await db.execute(sql`
    UPDATE ai_usage_budgets
       SET used = GREATEST(0, used - ${amount})
     WHERE user_id = ${userId}
       AND kind = ${kind}
       AND window_started_at <= ${reservedAt}
       AND window_started_at > ${reservedAt}::timestamptz - interval '24 hours'
  `);
}

export async function aiBudgetResetAt(
  userId: string,
  kind: AiBudgetKind,
  database?: AycDb,
): Promise<Date | undefined> {
  const db = database ?? (await getDb());
  const result = await db.execute<{ reset_at: Date }>(sql`
    SELECT window_started_at + interval '24 hours' AS reset_at
      FROM ai_usage_budgets
     WHERE user_id = ${userId} AND kind = ${kind}
  `);
  const value = result.rows[0]?.reset_at;
  return value ? new Date(value) : undefined;
}
