import { submitMockExam } from '@ayc/db';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { loadMockBank, scoreAnswers } from '@/lib/mock-exam';

export async function finishMockExam(userId: string, exam: { id: string; course: string; questionIds: string[]; answers: Record<string, string> }) {
  const bank = await loadMockBank(exam.course);
  if (!bank) return { error: 404 as const };
  for (const questionId of exam.questionIds) {
    const answer = exam.answers[questionId];
    if (answer === undefined) continue;
    const question = bank.byId.get(questionId);
    if (!question) return { error: 404 as const };
    try {
      await recordAnswer({ userId, course: exam.course, topicId: question.topicId, questionId, answer });
    } catch (error) {
      if (error instanceof AnswerRecordError) return { error: error.status };
      throw error;
    }
  }
  const score = scoreAnswers(exam.questionIds, exam.answers, bank.byId);
  const saved = await submitMockExam(userId, exam.id, score.correct);
  return saved ? { score } : { error: 404 as const };
}
