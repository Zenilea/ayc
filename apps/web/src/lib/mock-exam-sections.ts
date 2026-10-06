import { startFrqSection, type MockExam } from '@ayc/db';
import { mockExamExpired } from '@/lib/mock-exam-time';

export async function advanceExpiredSection(
  exam: MockExam,
  force = false,
): Promise<MockExam> {
  if (
    exam.kind !== 'mock' ||
    exam.section !== 'mcq' ||
    (!force && !mockExamExpired(exam.deadlineAt))
  )
    return exam;
  return (await startFrqSection(exam.userId, exam.id)) ?? exam;
}
