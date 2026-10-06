import {
  finishLockedMockExam,
  getDb,
  lockOpenMockExam,
  mockExamById,
  saveMockExamScore,
} from '@ayc/db';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { loadMockBank, scoreAnswers } from '@/lib/mock-exam';

type ExamSubmission = {
  id: string;
  course: string;
};

export async function finishMockExam(userId: string, exam: ExamSubmission) {
  const bank = await loadMockBank(exam.course);
  if (!bank) return { error: 404 as const };
  const db = await getDb();

  try {
    return await db.transaction(async (tx) => {
      const claimed = await lockOpenMockExam(userId, exam.id, tx);
      if (!claimed) {
        const saved = await mockExamById(userId, exam.id, tx);
        if (!saved?.submittedAt) return { error: 404 as const };
        const score = scoreAnswers(
          saved.questionIds,
          saved.answers,
          bank.byId,
          bank.course,
        );
        if (saved.correct !== null)
          return { score, exam: saved, duplicate: true as const };
        const recovered = await saveMockExamScore(
          userId,
          exam.id,
          score.correct,
          tx,
        );
        return recovered ? { score, exam: recovered } : { error: 404 as const };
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
      const pendingAt = new Date().toISOString();
      const finished = await finishLockedMockExam(
        userId,
        exam.id,
        score.correct,
        claimed.frqQuestionIds,
        pendingAt,
        tx,
      );
      return finished ? { score, exam: finished } : { error: 404 as const };
    });
  } catch (error) {
    if (error instanceof AnswerRecordError) return { error: error.status };
    throw error;
  }
}
