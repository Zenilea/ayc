import type { ContentQualityFinding } from './content-quality-config';
import { mcqs } from './mcq-shared';
import { splitMathSegments } from './math-segments';
import type { Question } from './schema';

const INTERROGATIVE_OPENERS = new Set([
  'how',
  'what',
  'when',
  'where',
  'which',
  'who',
  'whom',
  'whose',
  'why',
]);
const AUXILIARY_OPENERS = new Set([
  'am',
  'are',
  'can',
  'could',
  'did',
  'do',
  'does',
  'had',
  'has',
  'have',
  'is',
  'may',
  'might',
  'must',
  'shall',
  'should',
  'was',
  'were',
  'will',
  'would',
]);
const PREPOSITIONAL_OPENERS = new Set([
  'about',
  'after',
  'among',
  'at',
  'before',
  'between',
  'by',
  'during',
  'for',
  'from',
  'in',
  'into',
  'of',
  'on',
  'over',
  'through',
  'to',
  'under',
  'upon',
  'with',
  'within',
]);
const FINITE_VERBS = new Set([
  'act',
  'affect',
  'am',
  'apply',
  'are',
  'can',
  'change',
  'choose',
  'combine',
  'compare',
  'could',
  'describe',
  'did',
  'differ',
  'does',
  'do',
  'equal',
  'explain',
  'finds',
  'fit',
  'form',
  'gives',
  'had',
  'has',
  'have',
  'identify',
  'increase',
  'indicate',
  'is',
  'join',
  'lead',
  'link',
  'may',
  'mean',
  'might',
  'must',
  'occur',
  'predict',
  'produce',
  'reach',
  'represent',
  'result',
  'shall',
  'should',
  'show',
  'support',
  'use',
  'was',
  'were',
  'will',
  'would',
]);
const NON_SUBJECT_PRECEDERS = new Set([
  'a',
  'an',
  'at',
  'by',
  'for',
  'from',
  'higher',
  'in',
  'less',
  'more',
  'no',
  'of',
  'the',
  'this',
  'to',
  'with',
]);
const EXPLANATORY_TARGETS =
  'explanation|conclusion|inference|prediction|interpretation|justification|reason';
const TERM_HEADS =
  'term|structure|concept|effect|process|method|type|pattern|mechanism';

function hasFiniteVerb(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  return words.some((word, index) => {
    if (/^(?:am|are|be|been|being|is|was|were)$/u.test(word)) return true;
    const isKnownVerb =
      FINITE_VERBS.has(word) ||
      FINITE_VERBS.has(word.replace(/s$/u, '')) ||
      FINITE_VERBS.has(word.replace(/ies$/u, 'y'));
    const hasFiniteEnding =
      (/s$/u.test(word) &&
        !/(?:ures|ers|ors|ions|ties|ness|ics|ments|tions|ses|sis)$/u.test(
          word,
        )) ||
      /ed$/u.test(word);
    if (!isKnownVerb && !hasFiniteEnding) return false;
    if (index === 0) return true;
    const prior = words[index - 1] ?? '';
    return (
      !NON_SUBJECT_PRECEDERS.has(prior) &&
      !/(?:able|al|ful|ible|ing|ive|ous)$/u.test(prior)
    );
  });
}

function closingQuestion(prose: string): string | undefined {
  const questionEnd = prose.lastIndexOf('?');
  if (questionEnd < 0 || prose.slice(questionEnd + 1).trim()) return undefined;

  let start = 0;
  for (let index = 0; index < questionEnd; index++) {
    const punctuation = prose[index];
    if (!'.!?'.includes(punctuation ?? '')) continue;
    if (!/\s/u.test(prose[index + 1] ?? '')) continue;
    if (
      punctuation === '.' &&
      /\d/u.test(prose[index - 1] ?? '') &&
      /\d/u.test(prose[index + 1] ?? '')
    ) {
      continue;
    }
    start = index + 1;
  }
  return prose.slice(start, questionEnd + 1).trim();
}

function isCompleteClosingQuestion(stem: string): boolean {
  const prose = splitMathSegments(stem)
    .segments.map((segment) =>
      segment.kind === 'math' ? ' object ' : segment.text,
    )
    .join(' ');
  const closing = closingQuestion(prose);
  if (!closing) return false;
  const interrogativeOpening =
    `(?:(?:${[...PREPOSITIONAL_OPENERS].join('|')})\\s+)?` +
    `(?:${[...INTERROGATIVE_OPENERS].join('|')})`;
  const openerMatch = closing.match(
    new RegExp(
      `(?:^|,\\s*)(${interrogativeOpening}|${[...AUXILIARY_OPENERS].join('|')})\\b`,
      'iu',
    ),
  );
  const opener = openerMatch?.[1];
  const questionBody =
    openerMatch && opener
      ? closing.slice((openerMatch.index ?? 0) + openerMatch[0].length)
      : '';
  const auxiliaryOpener = opener?.trim().split(/\s+/u).at(-1)?.toLowerCase();
  return Boolean(
    opener &&
    (AUXILIARY_OPENERS.has(auxiliaryOpener ?? '') ||
      hasFiniteVerb(questionBody)),
  );
}

function stemFinding(
  course: string,
  question: Extract<Question, { kind: 'mcq' }>,
): ContentQualityFinding | undefined {
  if (
    !question.stem.trimEnd().endsWith('?') ||
    !isCompleteClosingQuestion(question.stem)
  ) {
    return {
      rule: 'mcq-stem-form',
      course,
      questionId: question.id,
      message:
        'stem must end with a complete question opened by an interrogative or auxiliary and containing a finite verb',
    };
  }
}

function optionFinding(
  course: string,
  question: Extract<Question, { kind: 'mcq' }>,
): ContentQualityFinding | undefined {
  const options = question.options.map((option) => option.text.trimStart());
  if (options.length < 2) return undefined;
  const closing = closingQuestion(questionText(question.stem));
  return closingQuestionRequestsReasoning(closing) &&
    options.some((option) => !hasFiniteVerb(option))
    ? {
        rule: 'mcq-option-form',
        course,
        questionId: question.id,
        message:
          'options answering an explanatory question must contain a finite verb',
      }
    : undefined;
}

function closingQuestionRequestsReasoning(
  closing: string | undefined,
): boolean {
  if (!closing) return false;
  const opener = closing.match(/\b(?:what|which|who|why|how)\b/iu);
  if (!opener || opener.index === undefined) return false;
  const request = closing.slice(opener.index).trim();
  if (/^(?:why|how)\b/iu.test(request) || /^what\s+links?\b/iu.test(request))
    return true;
  const asksForExplanation = new RegExp(
    `^(?:what|which)\\b(?:\\s+[\\p{L}-]+){0,3}\\s+(?:${EXPLANATORY_TARGETS})\\b`,
    'iu',
  );
  if (asksForExplanation.test(request)) {
    return true;
  }
  const termHead = new RegExp(
    `^(?:what|which)\\s+(?:\\p{L}+\\s+){0,2}(?:${TERM_HEADS})\\b`,
    'iu',
  ).test(request);
  const asksForInference = new RegExp(
    `^(?:what|which)\\b(?:(?!\\b(?:${TERM_HEADS})\\b)[\\s\\S])*\\b(?:conclude|infer|predict|interpret|justify|reason)\\b`,
    'iu',
  );
  return !termHead && asksForInference.test(request);
}

function questionText(stem: string): string {
  return splitMathSegments(stem)
    .segments.map((segment) =>
      segment.kind === 'math' ? ' object ' : segment.text,
    )
    .join(' ');
}

/** Enforce complete questions and readable prose option sets. */
export function checkMcqFormQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return mcqs(questions).flatMap((question) => {
    return [
      stemFinding(course, question),
      optionFinding(course, question),
    ].filter(
      (finding): finding is ContentQualityFinding => finding !== undefined,
    );
  });
}
