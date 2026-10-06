import type { Topic } from './schema.js';

type LessonTopic = Pick<Topic, 'id' | 'lesson'>;

function normalizeMath(value: string): string {
  return value
    .toLowerCase()
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\,/g, '')
    .replace(/\s+/g, '')
    .replace(/[{}]/g, '')
    .replace(/[.,;:!?]/g, '');
}

function mathSegments(value: string): string[] {
  const segments = [
    ...value.matchAll(/\$([^$]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]/gs),
  ]
    .map((match) => match[1] ?? match[2] ?? match[3] ?? '')
    .filter((segment) => segment.length > 0);
  return segments;
}

function coreExpressions(prompt: string): string[] {
  const segments = mathSegments(prompt);
  const candidates = segments.length
    ? segments
    : (prompt.match(/[A-Za-z0-9\\][A-Za-z0-9\\^_{}()[\]+*/=<>.-]{3,}/g) ?? []);
  return candidates
    .map(normalizeMath)
    .filter(
      (candidate) => candidate.length >= 6 && /[=+*/^_<>]/.test(candidate),
    );
}

/** Finds worked examples whose mathematical expression is already explained above. */
export function findExampleSpoilers(topic: LessonTopic): string[] {
  if (!topic.lesson) return [];
  const explanation = normalizeMath(topic.lesson.explanation);
  return coreExpressions(topic.lesson.example.prompt)
    .filter((expression) => explanation.includes(expression))
    .map(
      (expression) =>
        `${topic.id}: example expression repeats in lesson: ${expression}`,
    );
}
