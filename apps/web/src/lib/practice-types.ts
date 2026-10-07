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
  stimulus?: { title: string; body: string; note?: string };
};

export type McqItemData = BaseItem & { kind: 'mcq'; options: McqOption[] };
export type FrqItemData = BaseItem & {
  kind: 'frq';
  frqType?: string;
  points: number;
};
export type PracticeQuestion = McqItemData | FrqItemData;

export type McqAnswerOutcome = { kind: 'mcq'; correct: boolean };
export type FrqAnswerOutcome = { kind: 'frq' };
export type PracticeAnswerOutcome = McqAnswerOutcome | FrqAnswerOutcome;

export function answerOutcomeFromResume(
  answer: ResumedAnswer,
): PracticeAnswerOutcome {
  if (answer.reveal.kind === 'mcq')
    return { kind: 'mcq', correct: answer.reveal.correct };
  return { kind: 'frq' };
}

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
  answerTruncated?: boolean;
};
export type Reveal = McqReveal | FrqReveal;

export type McqResumedAnswer = {
  questionId: string;
  answer: string;
  reveal: McqReveal;
};
export type FrqResumedAnswer = {
  questionId: string;
  answer: string;
  reveal: FrqReveal;
};
export type ResumedAnswer = McqResumedAnswer | FrqResumedAnswer;

/** Shuffles options deterministically so hydration and repeated renders keep their order. */
export function shuffleOptions<T>(options: readonly T[], seed: string): T[] {
  const shuffled = [...options];
  let state = seedNumber(seed);
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(nextRandom() * (index + 1));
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

  function nextRandom() {
    let value = (state += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}

function seedNumber(seed: string) {
  let value = 5381;
  for (let index = 0; index < seed.length; index++)
    value = Math.imul(value, 33) ^ seed.charCodeAt(index);
  return value >>> 0;
}
