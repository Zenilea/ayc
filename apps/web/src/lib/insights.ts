export type AccuracyAttempt = {
  course: string;
  unit: number;
  difficulty: 1 | 2 | 3;
  correct: boolean | null;
  kind: 'mcq' | 'frq';
};

export type AccuracyCount = { correct: number; total: number; percent: number };
export type AccuracyRow = AccuracyCount & {
  key: string;
  course?: string;
  unit?: number;
};

function countAccuracy(attempts: readonly AccuracyAttempt[]): AccuracyCount {
  const graded = attempts.filter(
    (attempt) => attempt.kind === 'mcq' && attempt.correct !== null,
  );
  const correct = graded.filter((attempt) => attempt.correct === true).length;
  return {
    correct,
    total: graded.length,
    percent: graded.length ? Math.round((correct / graded.length) * 100) : 0,
  };
}

/** Accuracy counts saved MCQ attempts; ungraded FRQs never enter the denominator. */
export function accuracyByCourse(
  attempts: readonly AccuracyAttempt[],
): AccuracyRow[] {
  const courses = [
    ...new Set(attempts.map((attempt) => attempt.course)),
  ].sort();
  return courses.map((course) => ({
    key: course,
    course,
    ...countAccuracy(attempts.filter((attempt) => attempt.course === course)),
  }));
}

/** Nested course and unit rows, each using the same graded-MCQ denominator. */
export function accuracyByUnit(
  attempts: readonly AccuracyAttempt[],
): AccuracyRow[] {
  const pairs = [
    ...new Set(
      attempts.map((attempt) => `${attempt.course}\u0000${attempt.unit}`),
    ),
  ].sort();
  return pairs.map((pair) => {
    const [course, unit] = pair.split('\u0000');
    const number = Number(unit);
    return {
      key: `${course}-${unit}`,
      course,
      unit: number,
      ...countAccuracy(
        attempts.filter(
          (attempt) => attempt.course === course && attempt.unit === number,
        ),
      ),
    };
  });
}

export function accuracyByDifficulty(
  attempts: readonly AccuracyAttempt[],
): AccuracyRow[] {
  return ([1, 2, 3] as const).map((difficulty) => ({
    key: String(difficulty),
    ...countAccuracy(
      attempts.filter((attempt) => attempt.difficulty === difficulty),
    ),
  }));
}

export type DayActivity = { day: string; label: string; count: number };

/** A complete 14-day local-calendar window, including quiet days and both endpoints. */
export function activityWindow(
  counts: readonly { day: string; count: number }[],
  today: Date,
): DayActivity[] {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const byDay = new Map(counts.map((item) => [item.day, item.count]));
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(end);
    date.setDate(end.getDate() - (13 - index));
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const monthDay = String(date.getDate()).padStart(2, '0');
    const day = `${date.getFullYear()}-${month}-${monthDay}`;
    return {
      day,
      label: date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      count: byDay.get(day) ?? 0,
    };
  });
}
