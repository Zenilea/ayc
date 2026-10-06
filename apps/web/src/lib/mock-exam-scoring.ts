import type { Course, Question } from '@ayc/content';

export function scoreAnswers(
  questionIds: string[],
  answers: Record<string, string>,
  byId: Map<string, Question>,
  course: Course,
  correctOverride?: number,
) {
  const byQuestion = Object.fromEntries(
    questionIds.map((id) => {
      const question = byId.get(id);
      const answer = answers[id];
      return [
        id,
        {
          answered: answer !== undefined,
          correct: question?.kind === 'mcq' && answer === question.answer,
        },
      ];
    }),
  );
  const computedCorrect = Object.values(byQuestion).filter(
    (result) => result.correct,
  ).length;
  const correct = correctOverride ?? computedCorrect;
  const total = questionIds.length;
  const percent = total ? Math.round((correct * 100) / total) : 0;
  const ratio = total ? correct / total : 0;
  const estimatedAp = estimateApScore(course, ratio);
  return { correct, total, percent, ratio, estimatedAp, byQuestion };
}

export function estimateApScore(course: Course, ratio: number): number {
  const normalized = Math.max(0, Math.min(1, ratio));
  return (
    [...course.mockExam.scoreBands]
      .reverse()
      .find((band) => normalized >= band.minRatio)?.score ?? 1
  );
}

export function compositeApEstimate(
  course: Course,
  mcqRatio: number,
  frqRatio: number,
): number {
  return estimateApScore(
    course,
    course.mockExam.sectionI.weight * mcqRatio +
      course.mockExam.sectionII.weight * frqRatio,
  );
}
