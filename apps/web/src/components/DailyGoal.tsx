import { DAILY_GOAL, type StreakSummary } from '@/lib/streak';

/** Today's progress toward the goal. Text carries the meaning; the bar is a supplement. */
export function DailyGoal({ summary }: { summary: StreakSummary }) {
  const shown = Math.min(summary.todayCount, DAILY_GOAL);
  return (
    <div className="rounded-panel border border-line bg-paper p-5">
      <h2 className="font-display text-xl font-extrabold">Daily goal</h2>
      <p className="mt-2 text-sm text-muted">
        {summary.goalMet
          ? `Goal reached: ${summary.todayCount} questions answered today. Nicely done.`
          : `${summary.todayCount} of ${DAILY_GOAL} questions today`}
      </p>
      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-soft"
        role="progressbar"
        aria-valuenow={shown}
        aria-valuemin={0}
        aria-valuemax={DAILY_GOAL}
        aria-label={`${shown} of ${DAILY_GOAL} questions answered today`}
      >
        <div
          className="h-full rounded-full bg-ink"
          style={{ width: `${(shown / DAILY_GOAL) * 100}%` }}
        />
      </div>
    </div>
  );
}
