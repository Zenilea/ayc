import {
  AI_BUDGET_LIMIT_MESSAGES,
  aiBudgetResetAt,
  refundAiBudget,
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
  operations: {
    refund: typeof refundAiBudget;
    saveGrade: typeof saveFrqMockGrade;
  } = { refund: refundAiBudget, saveGrade: saveFrqMockGrade },
) {
  const bank = await loadMockBank(exam.course);
  if (!bank) return;
  const questionIds = onlyId ? [onlyId] : exam.frqQuestionIds;
  const candidates: {
    id: string;
    question: Extract<(typeof bank.all)[number], { kind: 'frq' }>;
    pendingAt: string;
    answer: string;
  }[] = [];
  for (const id of questionIds) {
    const question = bank.byId.get(id);
    if (!question || question.kind !== 'frq') continue;
    const pending = exam.frqGrades[id];
    if (pending?.status !== 'pending') continue;
    const answer = exam.frqAnswers[id] ?? '';
    if (answer.trim()) {
      candidates.push({ id, question, pendingAt: pending.pendingAt, answer });
      continue;
    }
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
  }
  if (candidates.length === 0) return;
  const reservedAt = now;
  if (
    !(await reserveAiBudget(
      exam.userId,
      'grade',
      candidates.length,
      reservedAt,
    ))
  ) {
    const resetAt = await aiBudgetResetAt(exam.userId, 'grade');
    const message = resetAt
      ? `Daily grading limit reached. It resets at ${resetAt.toISOString()}.`
      : DAILY_GRADING_LIMIT_MESSAGE;
    await Promise.all(
      candidates.map(({ id, pendingAt }) =>
        saveFrqMockGrade(exam.userId, exam.id, id, pendingAt, {
          status: 'failed',
          error: message,
        }),
      ),
    );
    return;
  }
  let next = 0;
  const worker = async () => {
    while (next < candidates.length) {
      const candidate = candidates[next++];
      if (!candidate) continue;
      const { id, question, pendingAt, answer } = candidate;
      try {
        const grade = await grader({
          course: bank.course.title,
          stem: question.stem,
          rubric: question.rubric,
          answer,
        });
        await operations.saveGrade(exam.userId, exam.id, id, pendingAt, {
          status: 'graded',
          criteria: grade.criteria,
          total: grade.total,
          max: grade.max,
          summary: grade.summary,
          model: grade.model,
        });
      } catch (error) {
        try {
          await operations.refund(exam.userId, 'grade', reservedAt);
        } catch {
          // A failed refund must not leave this claim pending.
        }
        console.warn('Mock exam FRQ grading failed', {
          examId: exam.id,
          questionId: id,
          error: gradingErrorMessage(error, answer),
        });
        try {
          await operations.saveGrade(exam.userId, exam.id, id, pendingAt, {
            status: 'failed',
            error: 'Grading could not be completed.',
          });
        } catch (saveError) {
          console.error('Mock exam FRQ failure could not be saved', {
            examId: exam.id,
            questionId: id,
            error: gradingErrorMessage(saveError, answer),
          });
        }
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(MAX_GRADING_CONCURRENCY, candidates.length) },
      worker,
    ),
  );
}
