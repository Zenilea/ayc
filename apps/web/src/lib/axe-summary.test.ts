import { describe, expect, it } from 'vitest';
import { aggregateAxeSummaries, type AxeSummary } from './axe-summary';

describe('aggregateAxeSummaries', () => {
  it('keeps each project state and deduplicates repeated states', () => {
    const desktop: AxeSummary = {
      project: 'dev',
      state: '/c/biology',
      violationCount: 0,
      violations: [],
    };
    const mobile = {
      ...desktop,
      project: 'mobile',
    };

    expect(aggregateAxeSummaries([[desktop], [mobile, desktop]])).toEqual([
      desktop,
      mobile,
    ]);
  });
});
