import type { ContentQualityFinding } from './content-quality-config';
import { mcqs } from './mcq-shared';
import { splitMathSegments } from './math-segments';
import type { Question } from './schema';

function proseOptionTexts(
  question: Extract<Question, { kind: 'mcq' }>,
): string[] {
  return question.options
    .map((option) =>
      splitMathSegments(option.text)
        .segments.filter((segment) => segment.kind === 'text')
        .map((segment) => segment.text)
        .join(' ')
        .trim(),
    )
    .filter(Boolean);
}

function isTelegraphicQuestion(stem: string): boolean {
  const prose = splitMathSegments(stem)
    .segments.map((segment) =>
      segment.kind === 'math' ? ' MATH ' : segment.text,
    )
    .join(' ');
  const finalQuestion = prose.match(/([^.!?]*\?)\s*$/u)?.[1]?.trim();
  if (!finalQuestion) return false;
  const words =
    finalQuestion.replace(/[?"')\]]+$/u, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length <= 4;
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
  const options = proseOptionTexts(question);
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
