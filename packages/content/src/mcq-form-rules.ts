import type { ContentQualityFinding } from './content-quality-config';
import { mcqs } from './mcq-shared';
import { splitMathSegments } from './math-segments';
import type { Question } from './schema';

const MATH_MARKER = '\uE000';

function isTelegraphicQuestion(stem: string): boolean {
  const prose = splitMathSegments(stem)
    .segments.map((segment) =>
      segment.kind === 'math' ? ` ${MATH_MARKER} ` : segment.text,
    )
    .join(' ');
  const finalQuestion = closingQuestion(prose);
  if (!finalQuestion || finalQuestion.includes(MATH_MARKER)) return false;
  const words =
    finalQuestion.replace(/[?"')\]]+$/u, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length <= 4;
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

function isIncompleteSentence(stem: string): boolean {
  return !/[?.!:)]\s*$|\$\s*$/u.test(stem.trim());
}

function stemFinding(
  course: string,
  question: Extract<Question, { kind: 'mcq' }>,
): ContentQualityFinding | undefined {
  if (isTelegraphicQuestion(question.stem)) {
    return {
      rule: 'mcq-stem-form',
      course,
      questionId: question.id,
      message: 'closing question must ask a complete, specific question',
    };
  }
  if (isIncompleteSentence(question.stem)) {
    return {
      rule: 'mcq-stem-form',
      course,
      questionId: question.id,
      message: 'sentence-completion stem must end with terminal punctuation',
    };
  }
}

function optionFinding(
  course: string,
  question: Extract<Question, { kind: 'mcq' }>,
): ContentQualityFinding | undefined {
  const options = question.options.map((option) => option.text.trimStart());
  if (options.length < 2) return undefined;
  const lowercase = options.every((option) =>
    /^\p{Ll}/u.test(option.trimStart()),
  );
  return lowercase
    ? {
        rule: 'mcq-option-form',
        course,
        questionId: question.id,
        message: 'prose options must begin as complete, parallel choices',
      }
    : undefined;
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
