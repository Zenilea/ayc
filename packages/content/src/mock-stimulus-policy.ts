export type MockStimulusPolicy = {
  minSets: number;
  maxSetShare: number;
};

export function requiredMockStimulusSets(
  course: string,
  questionCount: number,
  fullLengthCount: number,
  availableSetCount: number,
  shortestSetLength: number,
): number {
  const policy = mockStimulusPolicy(course);
  if (questionCount < shortestSetLength * 2 || fullLengthCount <= 0) return 0;
  return Math.min(
    availableSetCount,
    Math.round((policy.minSets * questionCount) / fullLengthCount),
  );
}

export const MOCK_STIMULUS_POLICIES: Readonly<
  Record<string, MockStimulusPolicy>
> = {
  biology: { minSets: 4, maxSetShare: 0.4 },
  'physics-1': { minSets: 3, maxSetShare: 0.3 },
  psychology: { minSets: 4, maxSetShare: 0.4 },
  'calculus-bc': { minSets: 0, maxSetShare: 0 },
};

export function mockStimulusPolicy(course: string): MockStimulusPolicy {
  return MOCK_STIMULUS_POLICIES[course] ?? { minSets: 0, maxSetShare: 0 };
}
