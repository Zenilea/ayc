import { eq } from 'drizzle-orm';
import { getDb } from './index.js';
import { attempts } from './schema.js';

/** Local calendar day key, YYYY-MM-DD, in the server's time zone. */
export function localDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Attempts per local day across every course, ascending by day.
 *
 * Bucketed in JS rather than SQL because "local" means the server's zone, which the
 * database session does not know. One student's history is small enough for this.
 */
export async function attemptsPerDay(userId: string): Promise<{ day: string; count: number }[]> {
  const db = await getDb();
  const rows = await db.select({ createdAt: attempts.createdAt }).from(attempts).where(eq(attempts.userId, userId));
  const counts = new Map<string, number>();
  for (const row of rows) {
    const day = localDayKey(row.createdAt);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
}
