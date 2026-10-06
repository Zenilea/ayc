import {
  advanceMockExamPart,
  mockExamById,
  startFrqSection,
  type MockExam,
} from '@ayc/db';
import { mockExamExpired } from '@/lib/mock-exam-time';

export async function advanceExpiredSection(
  exam: MockExam,
  force = false,
): Promise<MockExam> {
  if (exam.examPlan) {
    const hasNext = exam.partIndex + 1 < exam.examPlan.length;
    const deadline =
      exam.section === 'frq' ? exam.frqDeadlineAt : exam.deadlineAt;
    if (
      exam.kind !== 'mock' ||
      !hasNext ||
      (!force && !mockExamExpired(deadline))
    )
      return exam;
    const advanced = await advanceMockExamPart(exam);
    if (advanced) return advanced;
    return (await mockExamById(exam.userId, exam.id)) ?? exam;
  }
  if (
    exam.kind !== 'mock' ||
    exam.section !== 'mcq' ||
    (!force && !mockExamExpired(exam.deadlineAt))
  )
    return exam;
  return (await startFrqSection(exam.userId, exam.id)) ?? exam;
}
