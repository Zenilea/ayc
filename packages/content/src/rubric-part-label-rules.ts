import type { ContentQualityFinding } from './content-quality-config';
import type { Question } from './schema';

/**
 * A part label is a parenthesised lower-case letter. Labels nest, so a prompt
 * may write "(b)(i)" for a sub-part of part (b). Only the leading letter is
 * significant: a criterion labelled "(b)" covers all of part (b).
 */
const PART_LABEL = /(\([a-h]\))+/gu;

function partLabels(text: string): string[] {
  return [...text.matchAll(PART_LABEL)].map((match) => {
    const letters = match[0].match(/[a-h]/gu) ?? [];
    return letters[0] ?? '';
  });
}

function frqs(questions: Question[]): Extract<Question, { kind: 'frq' }>[] {
  return questions.flatMap((question) =>
    question.kind === 'frq' ? [question] : [],
  );
}

function criteriaOf(question: Extract<Question, { kind: 'frq' }>): string[] {
  return question.rubric.map((criterion) => criterion.criterion);
}

/**
 * A rubric criterion is labelled "(c) ...", so it points a student at a part
 * the prompt actually asks for. A criterion whose label is absent from the stem
 * sends a grader after a part that does not exist. Criteria with no part label
 * at all are left alone: the bank has a minority of items that label nothing.
 */
export function checkRubricPartLabelsQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return frqs(questions).flatMap((question) => {
    const stemLabels = new Set(partLabels(question.stem));
    if (stemLabels.size === 0) return [];
    return criteriaOf(question).flatMap((criterion) => {
      const [label] = partLabels(criterion);
      if (!label || stemLabels.has(label)) return [];
      return [
        {
          rule: 'rubric-part-labels' as const,
          course,
          questionId: question.id,
          message: `criterion labelled (${label}) has no matching part in the stem`,
          advisory: false,
        },
      ];
    });
  });
}
