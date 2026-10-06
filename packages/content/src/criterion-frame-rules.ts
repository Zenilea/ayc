import {
  CONTENT_QUALITY_THRESHOLDS,
  type ContentQualityFinding,
} from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import type { Question } from './schema';

type CriterionEntry = {
  questionId: string;
  opening: string;
};

function criterionEntries(questions: Question[]): CriterionEntry[] {
  return questions.flatMap((question) =>
    question.kind === 'frq'
      ? question.rubric.map((row) => ({
          questionId: question.id,
          opening: contentWordTokens(row.criterion)
            .slice(0, CONTENT_QUALITY_THRESHOLDS.criterionFrame.openingWords)
            .join(' '),
        }))
      : [],
  );
}

/** Finds rubric openings that repeat across a material share of a course. */
export function checkCriterionFrameQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const entries = criterionEntries(questions).filter((entry) => entry.opening);
  const threshold = CONTENT_QUALITY_THRESHOLDS.criterionFrame;
  if (entries.length < threshold.minimumCriteria) return [];

  const groups = new Map<string, Set<string>>();
  for (const entry of entries) {
    const ids = groups.get(entry.opening) ?? new Set<string>();
    ids.add(entry.questionId);
    groups.set(entry.opening, ids);
  }
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.opening, (counts.get(entry.opening) ?? 0) + 1);
  }

  return [...counts].flatMap(([opening, count]) => {
    const share = count / entries.length;
    if (count < threshold.minimumCriteria || share <= threshold.maximumShare)
      return [];
    const questionIds = [...groups.get(opening)!].sort();
    return [
      {
        rule: 'criterion-frame' as const,
        course,
        questionId: questionIds[0],
        questionIds,
        message:
          `first ${threshold.openingWords} normalized criterion words ` +
          `"${opening}" occur in ${count}/${entries.length} criteria ` +
          `(${(share * 100).toFixed(1)}%); vary the criterion opening`,
      },
    ];
  });
}
