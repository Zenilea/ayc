import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';

const commandLikeGroupPattern = /(?<![A-Za-z\\])([A-Za-z]+)\{/gu;

type LostBackslash = { token: string; offset: number };

function lostBackslashTokens(text: string): LostBackslash[] {
  const problems: LostBackslash[] = [];
  for (const segment of splitMathSegments(text).segments) {
    if (segment.kind !== 'math') continue;
    const math = segment.text;
    for (const match of math.matchAll(commandLikeGroupPattern)) {
      const token = match[1];
      if (
        token &&
        token.length >=
          CONTENT_QUALITY_THRESHOLDS.mathLostBackslash.minimumLetterRunLength
      ) {
        problems.push({
          token,
          offset: segment.start + segment.delimiter.length + (match.index ?? 0),
        });
      }
    }
  }
  return problems;
}

/** Catch command names such as `text{` after an editing escape was consumed. */
export function checkMathLostBackslashQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  const entries = contentStringValues(
    sourceValues?.questions ?? questions,
    sourceValues?.stimuli ?? stimuli,
  );
  for (const entry of entries) {
    for (const problem of lostBackslashTokens(entry.value)) {
      findings.push({
        rule: 'math-lost-backslash',
        course,
        ...(entry.itemType === 'question'
          ? { questionId: entry.itemId }
          : { stimulusIds: [entry.itemId] }),
        message:
          `${entry.itemType} field ${entry.path} has ${problem.token}{ ` +
          `without its TeX backslash inside math near offset ${problem.offset}`,
      });
    }
  }
  return findings;
}
