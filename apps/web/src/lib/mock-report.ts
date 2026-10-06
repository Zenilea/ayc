import { unitOf } from '@ayc/content';

export const MIN_QUESTIONS_FOR_ACCURACY = 3;

export function hasEnoughQuestions(total: number): boolean {
  return total >= MIN_QUESTIONS_FOR_ACCURACY;
}

export function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  if (minutesPart === 0) return `${secondsPart} s`;
  if (secondsPart === 0) return `${minutesPart} min`;
  return `${minutesPart} min ${secondsPart} s`;
}

export function mcqPartScoreCopy(
  answered: number,
  total: number,
  correct: number,
): string {
  if (answered === 0) return `0 of ${total} answered`;
  return `${answered} of ${total} answered, ${correct} correct`;
}

export function mockPartTitle(id: string): string | null {
  const part = /^part-(.+)$/.exec(id)?.[1];
  if (part) return `Part ${part.toUpperCase()}`;
  return null;
}

type QuestionResult = { answered: boolean; correct: boolean };
type Accuracy = { correct: number; total: number; answered: number };

function emptyAccuracy(): Accuracy {
  return { correct: 0, total: 0, answered: 0 };
}

function addResult<K>(
  scores: Map<K, Accuracy>,
  key: K,
  result: QuestionResult | undefined,
) {
  const score = scores.get(key) ?? emptyAccuracy();
  score.total++;
  if (result?.answered) {
    score.answered++;
    if (result.correct) score.correct++;
  }
  scores.set(key, score);
}

export function groupMockQuestionResults<T extends { topicId: string }>(
  questionIds: string[],
  questionsById: Map<string, T>,
  results: Record<string, QuestionResult>,
) {
  const byUnit = new Map<number, Accuracy>();
  const byTopic = new Map<string, Accuracy>();
  for (const questionId of questionIds) {
    const question = questionsById.get(questionId);
    if (!question) continue;
    const result = results[questionId];
    const unit = unitOf(question.topicId);
    addResult(byUnit, unit, result);
    addResult(byTopic, question.topicId, result);
  }
  return { byUnit, byTopic };
}
