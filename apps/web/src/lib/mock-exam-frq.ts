import type { Question } from '@ayc/content';
import { shuffled } from './mock-exam-random';

export function fillFrqSlots(
  slots: { frqType: string; points: number }[],
  pool: Extract<Question, { kind: 'frq' }>[],
  seen: Set<string>,
  random: () => number = Math.random,
): Extract<Question, { kind: 'frq' }>[] | undefined {
  const selected: Extract<Question, { kind: 'frq' }>[] = [];
  const used = new Set<string>();
  for (const slot of slots) {
    const candidates = pool.filter(
      (question) =>
        question.frqType !== undefined &&
        question.frqType === slot.frqType &&
        question.rubric.reduce((sum, item) => sum + item.points, 0) ===
          slot.points &&
        !used.has(question.id),
    );
    const unseen = shuffled(
      candidates.filter((question) => !seen.has(question.id)),
      random,
    );
    const previouslySeen = shuffled(
      candidates.filter((question) => seen.has(question.id)),
      random,
    );
    const question = [...unseen, ...previouslySeen][0];
    if (!question) return undefined;
    selected.push(question);
    used.add(question.id);
  }
  return selected;
}
