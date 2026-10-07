import katex from 'katex';
import {
  CONTENT_QUALITY_THRESHOLDS,
  type ContentQualityFinding,
  type ContentQualityRule,
} from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
  type ContentStringValue,
} from './content-string-values';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';

/** Collapse whitespace and fold case, except for symbol-only text such as genotypes (Tt x tt vs Tt x Tt). */
function normalizedOptionText(text: string): string {
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  return /\p{L}{4,}/u.test(collapsed) ? collapsed.toLowerCase() : collapsed;
}

/** Flag MCQs whose options repeat the same text after whitespace and case folding. */
export function checkOptionDuplicateQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    if (question.kind !== 'mcq') continue;
    const seen = new Map<string, string>();
    for (const option of question.options) {
      const normalized = normalizedOptionText(option.text);
      const first = seen.get(normalized);
      if (first === undefined) {
        seen.set(normalized, option.key);
        continue;
      }
      findings.push({
        rule: 'option-duplicate',
        course,
        questionId: question.id,
        message: `options ${first} and ${option.key} have the same text`,
      });
    }
  }
  return findings;
}

const wordPattern = /\p{L}+(?:['’]\p{L}+)*/gu;

/** Words outside math, with null marking a break (math, sentence punctuation or a number). */
function wordsOutsideMath(value: string): (string | null)[] {
  const words: (string | null)[] = [];
  for (const segment of splitMathSegments(value).segments) {
    if (segment.kind === 'math') {
      words.push(null);
      continue;
    }
    let previousEnd = 0;
    for (const match of segment.text.matchAll(wordPattern)) {
      const index = match.index ?? 0;
      if (/[^\s\p{L}'’\-/]/u.test(segment.text.slice(previousEnd, index))) {
        words.push(null);
      }
      words.push(match[0].toLowerCase());
      previousEnd = index + match[0].length;
    }
    words.push(null);
  }
  return words;
}

/** The first phrase of at least `minimumWords` words that appears twice in a row. */
export function findRepeatedPhrase(value: string): string | undefined {
  const words = wordsOutsideMath(value);
  const { minimumWords } = CONTENT_QUALITY_THRESHOLDS.repeatedPhrase;
  for (let start = 0; start < words.length; start++) {
    const maxLength = Math.floor((words.length - start) / 2);
    for (let length = minimumWords; length <= maxLength; length++) {
      const phrase = words.slice(start, start + length);
      if (phrase.includes(null)) break;
      const next = words.slice(start + length, start + 2 * length);
      if (phrase.every((word, index) => word === next[index])) {
        return phrase.join(' ');
      }
    }
  }
  return undefined;
}

type ItemProblem = { itemId: string; itemType: 'question' | 'stimulus' };

function groupedFindings(
  rule: ContentQualityRule,
  course: string,
  entries: ContentStringValue[],
  describe: (entry: ContentStringValue) => string[],
): ContentQualityFinding[] {
  const byItem = new Map<string, { item: ItemProblem; messages: string[] }>();
  for (const entry of entries) {
    const messages = describe(entry).map(
      (message) => `${entry.path}: ${message}`,
    );
    if (messages.length === 0) continue;
    const key = `${entry.itemType}:${entry.itemId}`;
    const group = byItem.get(key) ?? {
      item: { itemId: entry.itemId, itemType: entry.itemType },
      messages: [],
    };
    group.messages.push(...messages);
    byItem.set(key, group);
  }
  return [...byItem.values()].map(({ item, messages }) => ({
    rule,
    course,
    ...(item.itemType === 'question'
      ? { questionId: item.itemId }
      : { stimulusIds: [item.itemId] }),
    message: messages.join('; '),
  }));
}

function entriesFor(
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentStringValue[] {
  return contentStringValues(
    sourceValues?.questions ?? questions,
    sourceValues?.stimuli ?? stimuli,
  );
}

/** Flag a phrase of two or more words typed twice in a row, ignoring math. */
export function checkRepeatedPhraseQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  return groupedFindings(
    'repeated-phrase',
    course,
    entriesFor(questions, stimuli, sourceValues),
    (entry) => {
      const phrase = findRepeatedPhrase(entry.value);
      return phrase ? [`repeats "${phrase}" back to back`] : [];
    },
  );
}

function mathSegmentTexts(value: string): string[] {
  return splitMathSegments(value)
    .segments.filter((segment) => segment.kind === 'math')
    .map((segment) => segment.text);
}

function hasUnescapedPercent(math: string): boolean {
  for (let index = 0; index < math.length; index++) {
    if (math[index] === '\\') {
      index++;
      continue;
    }
    if (math[index] === '%') return true;
  }
  return false;
}

/** KaTeX reads an unescaped % in math as a comment and drops the rest. */
export function checkMathPercentQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  return groupedFindings(
    'math-percent',
    course,
    entriesFor(questions, stimuli, sourceValues),
    (entry) =>
      mathSegmentTexts(entry.value)
        .filter(hasUnescapedPercent)
        .map((math) => `unescaped % in math "${math}"`),
  );
}

/** Same options as the web renderer (apps/web Math.tsx) but strict about parse errors. */
function mathParseError(math: string): string | undefined {
  try {
    katex.renderToString(math, {
      throwOnError: true,
      output: 'html',
      trust: false,
      maxSize: 10,
      maxExpand: 100,
    });
    return undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return message.replace(/^KaTeX parse error:\s*/u, '');
  }
}

/** Report math that KaTeX cannot parse, such as a mangled \approxpprox command. */
export function checkMathCommandQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  return groupedFindings(
    'math-mangled-command',
    course,
    entriesFor(questions, stimuli, sourceValues),
    (entry) =>
      mathSegmentTexts(entry.value).flatMap((math) => {
        const error = mathParseError(math);
        return error ? [`math "${math}" does not parse: ${error}`] : [];
      }),
  );
}
