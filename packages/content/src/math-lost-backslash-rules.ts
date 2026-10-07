import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import { probableLostMathCommand } from './math-control-escapes';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';

const commandLikeGroupPattern = /(?<![A-Za-z\\])([A-Za-z]+)\{/gu;

type LostBackslash = { token: string; offset: number };

function lostBackslashTokens(text: string): LostBackslash[] {
  const problems: LostBackslash[] = [];
  for (const segment of splitMathSegments(text).segments) {
    if (segment.kind !== 'math') continue;
    const math = segment.text;
    for (let index = 0; index < math.length; index++) {
      const character = math[index];
      if (character !== '\n') continue;
      const command = probableLostMathCommand(math, index);
      problems.push({
        token: command ? `\\${command}` : 'line break',
        offset: segment.start + segment.delimiter.length + index,
      });
    }
    for (const match of math.matchAll(commandLikeGroupPattern)) {
      const previous = math[(match.index ?? 0) - 1];
      if (previous && previous.charCodeAt(0) <= 0x1f) continue;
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

/** Catch lost TeX commands after JSON escapes or edits consume a backslash. */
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
        message: problem.token.startsWith('\\')
          ? `${entry.itemType} field ${entry.path} has a control character where ${problem.token} ` +
            `may have lost its backslash inside math near offset ${problem.offset}`
          : `${entry.itemType} field ${entry.path} has ${problem.token} inside math near offset ${problem.offset}`,
      });
    }
  }
  return findings;
}
