import { DAILY_GOAL, type StreakSummary } from '@/lib/streak';
import { Progress } from '@/components/ui/progress';

/** Today's progress toward the goal. Text carries the meaning; the bar is a supplement. */
export function DailyGoal({ summary }: { summary: StreakSummary }) {
  const shown = Math.min(summary.todayCount, DAILY_GOAL);
  return (
    <div className="rounded-panel border border-line bg-paper p-3 sm:p-5">
      <h2 className="font-display text-lg font-extrabold sm:text-xl">
        Daily goal
      </h2>
      <p className="mt-1 text-sm text-muted sm:mt-2">
        {summary.goalMet
          ? `Goal reached: ${summary.todayCount} questions answered today. Nicely done.`
          : `${summary.todayCount} of ${DAILY_GOAL} questions today`}
      </p>
      <Progress
        value={shown}
        max={DAILY_GOAL}
        label={`${shown} of ${DAILY_GOAL} questions answered today`}
        className="mt-2 w-full sm:mt-3"
      />
    </div>
  );
}
