import Link from 'next/link';
import type { Course } from '@ayc/content';
import { ProgressRing } from './ProgressRing';

export type UnitProgress = { unit: number; started: number; total: number; value: number };

/**
 * Topics start counting as soon as anything has been answered in them, so a student
 * who has touched a topic sees the ring move even before anything is mastered.
 */
export function ringValue(started: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((started / total) * 100);
}

export function UnitPath({ course, progress }: { course: Course; progress: UnitProgress[] }) {
  const byUnit = new Map(progress.map((entry) => [entry.unit, entry]));
  return (
    <ol className="relative ml-2 space-y-3 before:absolute before:bottom-10 before:left-[23px] before:top-10 before:w-0.5 before:bg-line sm:ml-0 sm:space-y-4">
      {course.units.map((unit) => {
        const entry = byUnit.get(unit.number) ?? { unit: unit.number, started: 0, total: 0, value: 0 };
        return <li key={unit.number} className="relative">
          <Link href={`/c/${course.slug}/u/${unit.number}`} className="flex min-h-[88px] items-center gap-3 rounded-panel border border-line bg-paper p-3 shadow-sm transition-colors hover:border-[var(--course-accent)] sm:gap-5 sm:p-4">
            <span className="relative z-10 flex size-12 shrink-0 items-center justify-center rounded-full border-4 border-cream bg-[var(--course-tint)] font-display text-lg font-extrabold text-ink" aria-label={`Unit ${unit.number}`}>
              <span>{unit.number}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted">Unit {unit.number}</span>
              <span className="mt-1 block font-semibold leading-5">{unit.title}</span>
              <span className="mt-1 block text-xs text-muted">{entry.started} of {entry.total} topics started</span>
            </span>
            {unit.examWeight && <span className="hidden rounded-full bg-soft px-3 py-2 text-xs font-semibold text-muted sm:inline-flex">{unit.examWeight}</span>}
            <ProgressRing value={entry.value} label={`Unit ${unit.number} progress`} />
          </Link>
        </li>;
      })}
    </ol>
  );
}