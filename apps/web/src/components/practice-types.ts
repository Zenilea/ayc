export type McqOption = { key: string; text: string };
export type RubricCriterion = { points: number; criterion: string };
export type FrqGradeDisplay = {
  criteria: Array<{ awarded: number; max: number; feedback: string }>;
  total: number;
  max: number;
  summary: string;
  model?: string;
};

type BaseItem = {
  id: string;
  stem: string;
  difficulty: number;
};

export type McqItemData = BaseItem & { kind: 'mcq'; options: McqOption[] };
export type FrqItemData = BaseItem & { kind: 'frq' };
export type PracticeQuestion = McqItemData | FrqItemData;

export function practiceOptionIndex(key: string): number | null {
  const normalized = key.toLowerCase();
  if (/^[1-4]$/.test(normalized)) return Number(normalized) - 1;
  if (/^[a-d]$/.test(normalized)) return normalized.charCodeAt(0) - 97;
  return null;
}

/**
 * What the server reveals once an attempt is saved. Nothing here is part of the page
 * payload for an unanswered question; it arrives only in the POST /api/attempts
 * response (or, for a question already answered, in the page the server renders).
 */
export type McqReveal = {
  kind: 'mcq';
  correct: boolean;
  answer: string;
  rationales: Record<string, string>;
  attemptId?: string;
};
export type FrqReveal = {
  kind: 'frq';
  rubric: RubricCriterion[];
  attemptId?: string;
  grade?: FrqGradeDisplay | null;
};
export type Reveal = McqReveal | FrqReveal;

/**
 * The last recorded answer for one question, read from the database when the page
 * loads. `correct` is null for free response, which is how a restored free-text
 * answer is told apart from a restored multiple-choice one.
 */
export type ResumedAnswer = {
  attemptId?: string;
  questionId: string;
  answer: string;
  correct: boolean | null;
  /** Present only for an answered multiple-choice question, built on the server. */
  reveal?: Reveal;
  grade?: FrqGradeDisplay | null;
  answerTruncated?: boolean;
};

export function shuffleOptions<T>(
  options: readonly T[],
  random: () => number = globalThis.Math.random,
): T[] {
  const shuffled = [...options];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = globalThis.Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  if (
    shuffled.length > 1 &&
    shuffled.every((option, index) => option === options[index])
  ) {
    const first = shuffled.shift();
    if (first !== undefined) shuffled.push(first);
  }
  return shuffled;
}
