export function formatCriterionResult(
  criterion: string,
  awarded: number,
  max: number,
) {
  return {
    heading: criterion.trim().replace(/[.:]+$/, ''),
    score: formatPointScore(awarded, max),
  };
}

export function formatPointScore(points: number, maximum: number): string {
  return `${points} of ${maximum} ${maximum === 1 ? 'point' : 'points'}`;
}

export function criterionFeedbackForAnswer(
  answerStatus: 'submitted' | 'unanswered',
  feedback: string,
): string | null {
  return answerStatus === 'unanswered' || !feedback.trim() ? null : feedback;
}
