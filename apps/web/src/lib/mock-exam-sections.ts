import {
  advanceMockExamPart,
  mockExamById,
  parseMockExamPlan,
  startFrqSection,
} from '@ayc/db';
import { mockExamExpired } from '@/lib/mock-exam-time';
import type { MockExamWithPlan } from '@ayc/db';

export function hasNextMockExamPart(exam: MockExamWithPlan): boolean {
  return exam.partIndex + 1 < exam.examPlan.length;
}

export function nextMockExamPart(exam: MockExamWithPlan) {
  return exam.examPlan[exam.partIndex + 1];
}

export async function advanceExpiredSection(
  exam: MockExamWithPlan,
  force = false,
): Promise<MockExamWithPlan> {
  if (exam.examPlan.length > 0) {
    const deadline =
      exam.section === 'frq' ? exam.frqDeadlineAt : exam.deadlineAt;
    if (
      exam.kind !== 'mock' ||
      !hasNextMockExamPart(exam) ||
      (!force && !mockExamExpired(deadline))
    )
      return exam;
    const advanced = await advanceMockExamPart(exam, exam.partIndex);
    if (advanced) return advanced;
    return (await mockExamById(exam.userId, exam.id)) ?? exam;
  }
  if (
    exam.kind !== 'mock' ||
    exam.section !== 'mcq' ||
    (!force && !mockExamExpired(exam.deadlineAt))
  )
    return exam;
  const started = await startFrqSection(exam.userId, exam.id);
  return started ? parseMockExamPlan(started) : exam;
}

export function sectionPartIndex(
  partIndex: number,
  section: 'mcq' | 'frq',
  sectionOnePartCount: number,
): number {
  return section === 'frq'
    ? Math.max(0, partIndex - sectionOnePartCount)
    : partIndex;
}

export function nextSectionPartIndex(
  partIndex: number,
  section: 'mcq' | 'frq',
  sectionOnePartCount: number,
): number {
  return sectionPartIndex(partIndex + 1, section, sectionOnePartCount);
}
