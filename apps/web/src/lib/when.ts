/**
 * How a future date reads to a student. Calendar days, not elapsed milliseconds:
 * a card due at midnight tomorrow is "tomorrow" even when looked at at four in the
 * afternoon, which is four hours away and would round to today.
 */
export function daysUntil(date: Date, now: Date = new Date()): number {
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  return Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
}

export function whenLabel(date: Date | null, now: Date = new Date()): string {
  if (!date) return 'now';
  const days = daysUntil(date, now);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 30) return `in ${days} days`;
  const months = Math.round(days / 30);
  return months === 1 ? 'in a month' : `in ${months} months`;
}
