import type { Course, Question } from './schema';
import { mockStimulusPolicy } from './mock-stimulus-policy';

export type MockBankAudit = {
  distinctFullMocks: number;
  typedFrqShortage: boolean;
  missingCalculatorFlags: number;
  calculatorSplitShortage: boolean;
  stimulusSetShortage: boolean;
  discreteItemShortage: boolean;
  stimulusSets: { id: string; size: number }[];
  invalidStimulusSets: { id: string; size: number }[];
  frqTypeCounts: Map<string, number>;
  requiredFrqTypeCounts: Map<string, number>;
};

/** Audit how many disjoint full exams a course bank can supply. */
export function auditMockBank(
  course: Course,
  questions: Question[],
): MockBankAudit {
  const slots = course.mockExam.sectionII.parts.flatMap((part) =>
    part.kind === 'free-response' ? part.slots : [],
  );
  const requiredFrqTypeCounts = new Map<string, number>();
  for (const slot of slots) {
    requiredFrqTypeCounts.set(
      slot.frqType,
      (requiredFrqTypeCounts.get(slot.frqType) ?? 0) + 1,
    );
  }
  const frqTypeCounts = new Map<string, number>();
  const validFrqCounts = new Map<string, number>();
  for (const question of questions) {
    if (question.kind !== 'frq' || !question.frqType) continue;
    frqTypeCounts.set(
      question.frqType,
      (frqTypeCounts.get(question.frqType) ?? 0) + 1,
    );
    const expectedPoints = slots.find(
      (slot) => slot.frqType === question.frqType,
    )?.points;
    const actualPoints = question.rubric.reduce(
      (sum, criterion) => sum + criterion.points,
      0,
    );
    if (actualPoints === expectedPoints) {
      validFrqCounts.set(
        question.frqType,
        (validFrqCounts.get(question.frqType) ?? 0) + 1,
      );
    }
  }
  const typedFrqShortage = [...requiredFrqTypeCounts].some(
    ([frqType, needed]) => (validFrqCounts.get(frqType) ?? 0) < needed,
  );

  const mcqParts = course.mockExam.sectionI.parts.filter(
    (part) => part.kind === 'multiple-choice',
  );
  const requiredCalculatorFlags = mcqParts.flatMap((part) =>
    part.calculator ? [part.calculator] : [],
  );
  const calculatorMcqs = questions.filter(
    (question) => question.kind === 'mcq',
  );
  const missingCalculatorFlags = calculatorMcqs.filter((question) =>
    course.slug === 'calculus-bc'
      ? question.calculator !== 'none' && question.calculator !== 'required'
      : question.calculator !== undefined,
  ).length;
  const calculatorSplitShortage = requiredCalculatorFlags.some((flag) => {
    const available = calculatorMcqs.filter(
      (question) => question.calculator === flag,
    ).length;
    const needed = mcqParts
      .filter((part) => part.calculator === flag)
      .reduce((sum, part) => sum + part.questionCount, 0);
    return available < needed;
  });

  const groupedStimuli = new Map<string, number>();
  for (const question of questions) {
    if (question.kind !== 'mcq' || !question.stimulusId) continue;
    groupedStimuli.set(
      question.stimulusId,
      (groupedStimuli.get(question.stimulusId) ?? 0) + 1,
    );
  }
  const stimulusSets = [...groupedStimuli]
    .filter(([, size]) => size > 1)
    .map(([id, size]) => ({ id, size }));
  const sharedStimulusIds = new Set(stimulusSets.map((set) => set.id));
  const invalidStimulusSets = [...groupedStimuli]
    .filter(([, size]) =>
      course.slug === 'calculus-bc' ? size > 1 : size < 2 || size > 5,
    )
    .map(([id, size]) => ({ id, size }));
  const stimulusPolicy = mockStimulusPolicy(course.slug);
  const requiredSetCount = stimulusPolicy.minSets;
  const stimulusSetShortage = stimulusSets.length < requiredSetCount;
  const minimumSetItems = stimulusSets
    .slice(0, requiredSetCount)
    .reduce((sum, group) => sum + group.size, 0);
  const fullMcqCount = mcqParts.reduce(
    (sum, part) => sum + part.questionCount,
    0,
  );
  const cappedSetItems = Math.floor(fullMcqCount * stimulusPolicy.maxSetShare);
  const discreteNeed = fullMcqCount - Math.min(minimumSetItems, cappedSetItems);
  const discreteCount = calculatorMcqs.filter(
    (question) =>
      !question.stimulusId || !sharedStimulusIds.has(question.stimulusId),
  ).length;
  const discreteItemShortage = discreteCount < discreteNeed;

  const capacityFactors = [
    ...[...requiredFrqTypeCounts].map(([frqType, needed]) =>
      Math.floor((validFrqCounts.get(frqType) ?? 0) / needed),
    ),
    ...[...new Set(requiredCalculatorFlags)].map((flag) => {
      const available = calculatorMcqs.filter(
        (question) => question.calculator === flag,
      ).length;
      const needed = mcqParts
        .filter((part) => part.calculator === flag)
        .reduce((sum, part) => sum + part.questionCount, 0);
      return Math.floor(available / needed);
    }),
    Math.floor(discreteCount / Math.max(1, discreteNeed)),
    requiredSetCount
      ? Math.floor(stimulusSets.length / requiredSetCount)
      : Number.MAX_SAFE_INTEGER,
  ];

  return {
    distinctFullMocks: Math.min(...capacityFactors),
    typedFrqShortage,
    missingCalculatorFlags,
    calculatorSplitShortage,
    stimulusSetShortage,
    discreteItemShortage,
    stimulusSets,
    invalidStimulusSets,
    frqTypeCounts,
    requiredFrqTypeCounts,
  };
}
