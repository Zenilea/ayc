/**
 * Streak maths over local calendar day keys (YYYY-MM-DD). Pure: callers supply "today".
 *
 * Rule: a run is active days joined by gaps of at most one inactive day. One quiet
 * day never ends a run; two in a row do. The streak counts active days only, so a
 * forgiven day adds nothing. Days are compared as calendar dates (UTC arithmetic on
 * the date parts), never as 24-hour multiples, so DST cannot shift anything.
 */
export const DAILY_GOAL = 10;

export type StreakSummary = {
  current: number;
  longest: number;
  /** True when there is history but no live run: the student is back after a pause. */
  returning: boolean;
  todayCount: number;
  goalMet: boolean;
};

function dayNumber(key: string): number {
  const [year, month, day] = key.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Calendar days from `from` to `to`; both are day keys. */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

export function summarizeStreak(
  days: { day: string; count: number }[],
  today: string,
): StreakSummary {
  const active = days
    .filter((entry) => entry.count > 0 && entry.day <= today)
    .map((entry) => entry.day)
    .sort();
  const todayCount = days.find((entry) => entry.day === today)?.count ?? 0;
  const goalMet = todayCount >= DAILY_GOAL;

  // Split into runs: a gap of 1 or 2 day numbers (zero or one inactive day between) continues.
  const runs: string[][] = [];
  for (const day of active) {
    const run = runs[runs.length - 1];
    if (run && daysBetween(run[run.length - 1]!, day) <= 2) run.push(day);
    else runs.push([day]);
  }
  const longest = Math.max(0, ...runs.map((run) => run.length));
  const last = runs[runs.length - 1];
  // Alive while the latest active day is today, yesterday, or the day before:
  // today having no activity yet never ends a run.
  const alive =
    last !== undefined && daysBetween(last[last.length - 1]!, today) <= 2;
  return {
    current: alive ? last.length : 0,
    longest,
    // Also true on the first active day of a fresh run that follows an ended one.
    returning:
      active.length > 0 &&
      (!alive || (runs.length > 1 && last.length === 1 && last[0] === today)),
    todayCount,
    goalMet,
  };
}

/** The current-streak slot: a count while a run is live, otherwise a gentle invitation, never "0 days". */
export function currentStreakLabel(summary: StreakSummary): {
  text: string;
  isCount: boolean;
} {
  if (summary.current === 0)
    return { text: 'Starts with your next answer', isCount: false };
  return {
    text: `${summary.current} ${summary.current === 1 ? 'day' : 'days'}`,
    isCount: true,
  };
}
