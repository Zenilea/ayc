import { describe, expect, it } from 'vitest';
import { daysUntil, whenLabel } from '../src/lib/when';

// Late afternoon, so "tomorrow at midnight" is only a few hours away.
const AFTERNOON = new Date('2026-03-10T16:30:00');

describe('reading a future date to a student', () => {
  it('calls midnight tomorrow tomorrow, even when it is only hours away', () => {
    const tomorrowMidnight = new Date('2026-03-11T00:00:00');
    expect(daysUntil(tomorrowMidnight, AFTERNOON)).toBe(1);
    expect(whenLabel(tomorrowMidnight, AFTERNOON)).toBe('tomorrow');
  });

  it('calls later today today', () => {
    expect(whenLabel(new Date('2026-03-10T23:00:00'), AFTERNOON)).toBe('today');
  });

  it('calls a past date today rather than a negative count', () => {
    expect(whenLabel(new Date('2026-03-01T09:00:00'), AFTERNOON)).toBe('today');
  });

  it('counts whole days across the month', () => {
    expect(whenLabel(new Date('2026-03-13T00:00:00'), AFTERNOON)).toBe(
      'in 3 days',
    );
  });

  it('switches to months beyond a month out', () => {
    expect(whenLabel(new Date('2026-04-10T00:00:00'), AFTERNOON)).toBe(
      'in a month',
    );
    expect(whenLabel(new Date('2026-07-10T00:00:00'), AFTERNOON)).toBe(
      'in 4 months',
    );
  });

  it('has nothing to say about a date it was not given', () => {
    expect(whenLabel(null)).toBe('now');
  });

  it('is not fooled by the hour of the day either side of midnight', () => {
    const midnight = new Date('2026-03-11T00:00:00');
    expect(whenLabel(midnight, new Date('2026-03-10T00:30:00'))).toBe(
      'tomorrow',
    );
    expect(whenLabel(midnight, new Date('2026-03-10T23:30:00'))).toBe(
      'tomorrow',
    );
  });
});
