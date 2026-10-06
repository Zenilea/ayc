export function formatCriterionResult(
  criterion: string,
  awarded: number,
  max: number,
) {
  return {
    heading: criterion.trim().replace(/[.:]+$/, ''),
    score: `${awarded} of ${max} ${max === 1 ? 'point' : 'points'}`,
  };
}

export function criterionFeedbackForAnswer(answer: string, feedback: string) {
  if (
    !answer.trim() &&
    /^no answer (?:was )?submitted\b/i.test(feedback.trim())
  )
    return null;
  return feedback;
}
