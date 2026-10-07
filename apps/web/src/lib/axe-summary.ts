import { z } from 'zod';

export const AxeSummarySchema = z.object({
  project: z.string(),
  state: z.string(),
  violationCount: z.number().int().nonnegative(),
  violations: z.array(
    z.object({
      ruleId: z.string(),
      impact: z.string(),
      target: z.string(),
      help: z.string(),
    }),
  ),
});

export const AxeSummaryListSchema = z.array(AxeSummarySchema);

export type AxeSummary = {
  project: string;
  state: string;
  violationCount: number;
  violations: Array<{
    ruleId: string;
    impact: string;
    target: string;
    help: string;
  }>;
};

export function aggregateAxeSummaries(
  groups: readonly (readonly AxeSummary[])[],
): AxeSummary[] {
  const summariesByState = new Map<string, AxeSummary>();
  for (const group of groups) {
    for (const summary of group) {
      summariesByState.set(`${summary.project}\0${summary.state}`, summary);
    }
  }
  return [...summariesByState.values()].sort(
    (left, right) =>
      left.project.localeCompare(right.project) ||
      left.state.localeCompare(right.state),
  );
}
