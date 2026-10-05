import { currentStreakLabel, type StreakSummary } from '@/lib/streak';

const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

function message(summary: StreakSummary, hasHistory: boolean): string {
  if (!hasHistory)
    return 'Answer a question whenever you are ready and your streak starts here.';
  if (summary.returning)
    return 'Picked up where you left off. Good to see you.';
  return 'A day off here and there is fine. Your streak keeps going.';
}

export function StreakCard({
  summary,
  hasHistory,
}: {
  summary: StreakSummary;
  hasHistory: boolean;
}) {
  const current = currentStreakLabel(summary);
  return (
    <div className="rounded-panel border border-line bg-paper p-5">
      <h2 className="font-display text-xl font-extrabold">Study streak</h2>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-sm text-muted">Current streak</dt>
          {current.isCount ? (
            <dd className="font-display text-3xl font-extrabold">
              {current.text}
            </dd>
          ) : (
            <dd className="text-sm text-muted">{current.text}</dd>
          )}
        </div>
        <div>
          <dt className="text-sm text-muted">Longest streak</dt>
          <dd className="font-display text-3xl font-extrabold">
            {plural(summary.longest)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-sm text-muted">{message(summary, hasHistory)}</p>
    </div>
  );
}
