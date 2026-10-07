import { describe, expect, it } from 'vitest';
import {
  aggregateAxeSummaries,
  AxeSummaryListSchema,
  type AxeSummary,
} from './axe-summary';

describe('aggregateAxeSummaries', () => {
  it('merges isolated test files by project and state', () => {
    const desktop: AxeSummary = {
      project: 'dev',
      state: '/c/biology',
      violationCount: 0,
      violations: [],
    };
    const desktopSavedPractice = {
      ...desktop,
      state: 'practice answer revealed',
    };
    const mobileReport = {
      ...desktop,
      project: 'mobile',
      state: 'submitted mock exam report',
    };

    expect(
      aggregateAxeSummaries([
        [desktop],
        [desktopSavedPractice],
        [mobileReport, desktop],
      ]),
    ).toEqual([desktop, desktopSavedPractice, mobileReport]);
  });
});

describe('AxeSummaryListSchema', () => {
  it('rejects incomplete per-test axe summaries', () => {
    expect(() =>
      AxeSummaryListSchema.parse([{ project: 'desktop' }]),
    ).toThrow();
  });
});
