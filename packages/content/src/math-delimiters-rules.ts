import type { ContentQualityFinding } from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';

const texCommandPattern = /\\[A-Za-z]{2,}/u;
const literalEscapePattern = /\\[nt]/u;

type DelimiterProblem = {
  unbalancedDollars: number;
  hasOutsideMathCommand: boolean;
  hasOutsideMathEscape: boolean;
};

function findDelimiterProblems(value: string): DelimiterProblem {
  const parsed = splitMathSegments(value);
  const text = parsed.segments
    .filter((segment) => segment.kind === 'text')
    .map((segment) => segment.text)
    .join(' ');
  return {
    unbalancedDollars: parsed.unmatchedDelimiters.length,
    hasOutsideMathCommand: texCommandPattern.test(text),
    hasOutsideMathEscape: literalEscapePattern.test(text),
  };
}

function findingReasons(problems: DelimiterProblem): string[] {
  return [
    problems.unbalancedDollars > 0
      ? 'unbalanced math dollar delimiter'
      : undefined,
    problems.hasOutsideMathCommand
      ? 'TeX command outside math delimiters'
      : undefined,
    problems.hasOutsideMathEscape
      ? 'literal \\n or \\t sequence outside math'
      : undefined,
  ].filter((reason): reason is string => reason !== undefined);
}

/** Ensure TeX commands and escaped newlines remain inside valid math markup. */
export function checkMathDelimiterQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  const entries = contentStringValues(
    sourceValues?.questions ?? questions,
    sourceValues?.stimuli ?? stimuli,
  );
  return entries.flatMap((entry) => {
    const reasons = findingReasons(findDelimiterProblems(entry.value));
    if (reasons.length === 0) return [];
    return [
      {
        rule: 'math-delimiters' as const,
        course,
        ...(entry.itemType === 'question'
          ? { questionId: entry.itemId }
          : { stimulusIds: [entry.itemId] }),
        message: `${entry.itemType} field ${entry.path} has ${reasons.join(' and ')}`,
      },
    ];
  });
}
