import { claimMockExam, saveMockExamScore } from '@ayc/db';
import { AnswerRecordError, recordAnswer } from '@/lib/attempts';
import { loadMockBank, scoreAnswers } from '@/lib/mock-exam';

export async function finishMockExam(
  userId: string,
  exam: {
    id: string;
    course: string;
    questionIds: string[];
    answers: Record<string, string>;
  },
) {
  const claimed = await claimMockExam(userId, exam.id);
  if (!claimed) return { alreadySubmitted: true as const };
  const bank = await loadMockBank(exam.course);
  if (!bank) return { error: 404 as const };
  for (const questionId of claimed.questionIds) {
    const answer = claimed.answers[questionId];
    if (answer === undefined) continue;
    const question = bank.byId.get(questionId);
    if (!question) return { error: 404 as const };
    try {
      await recordAnswer({
        userId,
        course: claimed.course,
        topicId: question.topicId,
        questionId,
        answer,
      });
    } catch (error) {
      if (error instanceof AnswerRecordError) return { error: error.status };
      throw error;
    }
  }
  const score = scoreAnswers(claimed.questionIds, claimed.answers, bank.byId);
  const saved = await saveMockExamScore(userId, exam.id, score.correct);
  return saved ? { score } : { error: 404 as const };
}

/** Recover a claimed exam if the process stopped before writing its score. */
export async function recoverMockExamScore(
  userId: string,
  exam: {
    id: string;
    course: string;
    questionIds: string[];
    answers: Record<string, string>;
    submittedAt: Date | null;
    correct: number | null;
  },
) {
  if (!exam.submittedAt || exam.correct !== null) return exam.correct;
  const bank = await loadMockBank(exam.course);
  if (!bank) return null;
  const score = scoreAnswers(exam.questionIds, exam.answers, bank.byId);
  const saved = await saveMockExamScore(userId, exam.id, score.correct);
  return saved?.correct ?? null;
}
