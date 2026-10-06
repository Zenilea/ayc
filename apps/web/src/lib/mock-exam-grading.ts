import {
  AI_BUDGET_LIMIT_MESSAGES,
  reserveAiBudget,
  saveFrqMockGrade,
  type MockExam,
} from '@ayc/db';
import { gradeFrq, type FrqGrade, type GradeFrqInput } from '@/lib/grading';
import { loadMockBank } from '@/lib/mock-exam';

const MAX_GRADING_CONCURRENCY = 2;
export const DAILY_GRADING_LIMIT_MESSAGE = AI_BUDGET_LIMIT_MESSAGES.grade;

function gradingErrorMessage(error: unknown, answer: string): string {
  const message = error instanceof Error ? error.message : 'Unknown error';
  const studentText = answer.trim();
  return (
    studentText
      ? message.replaceAll(studentText, '[response redacted]')
      : message
  ).slice(0, 300);
}

export async function gradeMockFrqs(
  exam: MockExam,
  onlyId?: string,
  grader: (input: GradeFrqInput) => Promise<FrqGrade> = gradeFrq,
  now = new Date(),
) {
  const bank = await loadMockBank(exam.course);
  if (!bank) return;
  const questionIds = onlyId ? [onlyId] : exam.frqQuestionIds;
  let next = 0;
  const worker = async () => {
    while (next < questionIds.length) {
      const id = questionIds[next++];
      if (!id) continue;
      const question = bank.byId.get(id);
      if (!question || question.kind !== 'frq') continue;
      const pending = exam.frqGrades[id];
      if (pending?.status !== 'pending') continue;
      const answer = exam.frqAnswers[id] ?? '';
      if (!answer.trim()) {
        await saveFrqMockGrade(exam.userId, exam.id, id, pending.pendingAt, {
          status: 'graded',
          criteria: question.rubric.map((criterion) => ({
            awarded: 0,
            max: criterion.points,
            feedback: 'No answer was submitted for this question.',
          })),
          total: 0,
          max: question.rubric.reduce((sum, item) => sum + item.points, 0),
          summary: 'No answer was submitted for this question.',
          model: 'none',
        });
        continue;
      }
      if (!(await reserveAiBudget(exam.userId, 'grade', 1, now))) {
        await saveFrqMockGrade(exam.userId, exam.id, id, pending.pendingAt, {
          status: 'failed',
          error: DAILY_GRADING_LIMIT_MESSAGE,
        });
        continue;
      }
      try {
        const grade = await grader({
          course: bank.course.title,
          stem: question.stem,
          rubric: question.rubric,
          answer,
        });
        await saveFrqMockGrade(exam.userId, exam.id, id, pending.pendingAt, {
          status: 'graded',
          criteria: grade.criteria,
          total: grade.total,
          max: grade.max,
          summary: grade.summary,
          model: grade.model,
        });
      } catch (error) {
        console.warn('Mock exam FRQ grading failed', {
          examId: exam.id,
          questionId: id,
          error: gradingErrorMessage(error, answer),
        });
        await saveFrqMockGrade(exam.userId, exam.id, id, pending.pendingAt, {
          status: 'failed',
          error: 'Grading could not be completed.',
        });
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(MAX_GRADING_CONCURRENCY, questionIds.length) },
      worker,
    ),
  );
}
