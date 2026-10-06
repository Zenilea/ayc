import type { ContentQualityFinding } from './content-quality-config';
import type { Question } from './schema';

const FUNCTION_NAME =
  /(?<![\\\p{L}])(?:arcsin|arccos|arctan|sin|cos|tan|sec|csc|cot|ln|log|exp|lim)\b/u;
const MATH_SPAN = /\$\$([\s\S]*?)\$\$|\$([^$]*?)\$/gu;

function includesBareFunction(text: string): boolean {
  return [...text.matchAll(MATH_SPAN)].some((match) =>
    FUNCTION_NAME.test(match[1] ?? match[2] ?? ''),
  );
}

function hasBareFunction(value: unknown): boolean {
  if (typeof value === 'string') return includesBareFunction(value);
  if (Array.isArray(value)) return value.some(hasBareFunction);
  if (value && typeof value === 'object') {
    return Object.values(value).some(hasBareFunction);
  }
  return false;
}

/** Find unescaped function names in every authored math span on an item. */
export function checkMathMarkup(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return questions.flatMap((question) =>
    hasBareFunction(question)
      ? [
          {
            rule: 'math-markup' as const,
            course,
            questionId: question.id,
            message: 'write math function names with a leading backslash',
          },
        ]
      : [],
  );
}
