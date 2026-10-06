import { claimMockExam, getDb, mockExamById, saveMockExamScore } from '@ayc/db';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { loadMockBank, scoreAnswers } from '@/lib/mock-exam';

type ExamSubmission = {
  id: string;
  course: string;
  questionIds: string[];
  answers: Record<string, string>;
};

export async function finishMockExam(userId: string, exam: ExamSubmission) {
  const bank = await loadMockBank(exam.course);
  if (!bank) return { error: 404 as const };
  const db = await getDb();

  try {
    return await db.transaction(async (tx) => {
      const claimed = await claimMockExam(userId, exam.id, tx);
      if (!claimed) {
        const saved = await mockExamById(userId, exam.id, tx);
        if (!saved?.submittedAt) return { error: 404 as const };
        const score = scoreAnswers(
          saved.questionIds,
          saved.answers,
          bank.byId,
          bank.course,
        );
        if (saved.correct !== null) return { score };
        const recovered = await saveMockExamScore(
          userId,
          exam.id,
          score.correct,
          tx,
        );
        return recovered ? { score } : { error: 404 as const };
      }

      for (const questionId of claimed.questionIds) {
        const answer = claimed.answers[questionId];
        if (answer === undefined) continue;
        const question = bank.byId.get(questionId);
        if (!question) throw new AnswerRecordError('Unknown question', 404);
        await recordAnswer({
          userId,
          course: claimed.course,
          topicId: question.topicId,
          questionId,
          answer,
          db: tx,
        });
      }

      const score = scoreAnswers(
        claimed.questionIds,
        claimed.answers,
        bank.byId,
        bank.course,
      );
      const saved = await saveMockExamScore(userId, exam.id, score.correct, tx);
      return saved ? { score } : { error: 404 as const };
    });
  } catch (error) {
    if (error instanceof AnswerRecordError) return { error: error.status };
    throw error;
  }
}
