import {
  CONTENT_QUALITY_THRESHOLDS,
  type ContentQualityFinding,
} from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import type { Question, Stimulus } from './schema';

const mathSegmentPattern = /\$[^$\n]+\$/gu;
const texCommandPattern = /\\[A-Za-z]{2,}/u;
const literalEscapePattern = /\\[nt]/u;

type DelimiterProblem = {
  unbalancedDollars: number;
  hasOutsideMathCommand: boolean;
  hasOutsideMathEscape: boolean;
};

function outsideMathText(value: string): {
  text: string;
  unmatchedDollars: number[];
} {
  const outside = value.split('');
  const pairedDollarIndexes = new Set<number>();
  for (const match of value.matchAll(mathSegmentPattern)) {
    const start = match.index ?? 0;
    for (let index = start; index < start + match[0].length; index++) {
      pairedDollarIndexes.add(index);
      outside[index] = ' ';
    }
  }
  const unmatchedDollars: number[] = [];
  for (let index = 0; index < value.length; index++) {
    if (value[index] === '$' && !pairedDollarIndexes.has(index)) {
      unmatchedDollars.push(index);
    }
  }
  return { text: outside.join(''), unmatchedDollars };
}

function isCurrencyDollar(value: string, index: number): boolean {
  return CONTENT_QUALITY_THRESHOLDS.mathDelimiters.currencyAmountPattern.test(
    value.slice(index + 1),
  );
}

function findDelimiterProblems(value: string): DelimiterProblem {
  const outside = outsideMathText(value);
  const unbalancedDollars = outside.unmatchedDollars.filter(
    (index) => !isCurrencyDollar(value, index),
  ).length;
  return {
    unbalancedDollars,
    hasOutsideMathCommand: texCommandPattern.test(outside.text),
    hasOutsideMathEscape: literalEscapePattern.test(outside.text),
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
