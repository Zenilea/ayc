import type { Question } from '@ayc/content';
import type {
  FrqGradeDisplay,
  PracticeQuestion,
  Reveal,
} from '@/lib/practice-types';
import { frqDisplayLabel } from './frq-label';

export type McqPracticeQuestion = Omit<
  Extract<PracticeQuestion, { kind: 'mcq' }>,
  'difficulty'
> &
  Pick<Question, 'difficulty'>;

/**
 * Keeps only questions the practice page can actually mark, and strips everything
 * that would give the answer away. The client type has no `answer`, no per-option
 * rationale and no `rubric`; those travel only in the POST /api/attempts response
 * (see `revealFor`). The content schema requires an answer key for MCQs and a rubric
 * for FRQs, so every parsed question can be rendered and marked.
 */
export function usableQuestions(
  questions: Question[],
  stimuli: { id: string; title: string; body: string; note?: string }[] = [],
): PracticeQuestion[] {
  return questions.flatMap((question): PracticeQuestion[] => {
    const stimulus = stimuli.find((item) => item.id === question.stimulusId);
    const base = {
      id: question.id,
      stem: question.stem,
      difficulty: question.difficulty,
      ...(stimulus ? { stimulus } : {}),
    };
    if (question.kind === 'mcq') {
      return [
        {
          ...base,
          kind: 'mcq',
          options: question.options.map(({ key, text }) => ({ key, text })),
        },
      ];
    }
    return [
      {
        ...base,
        kind: 'frq',
        frqLabel: frqDisplayLabel(
          question.frqType,
          question.rubric.reduce((sum, item) => sum + item.points, 0),
        ),
      },
    ];
  });
}

/**
 * The reveal for a saved attempt, built on the server from the bank. `correct` is the
 * server's own verdict for a multiple-choice answer. Returns null when the question
 * has not produced an MCQ verdict yet.
 */
export function revealFor(
  question: Question,
  correct: boolean | null,
  attemptId?: string,
  grade?: FrqGradeDisplay | null,
): Reveal | null {
  if (question.kind === 'mcq') {
    if (correct === null) return null;
    return {
      kind: 'mcq',
      correct,
      answer: question.answer,
      ...(attemptId ? { attemptId } : {}),
      rationales: Object.fromEntries(
        question.options.map((option) => [option.key, option.rationale]),
      ),
    };
  }
  return {
    kind: 'frq',
    ...(attemptId ? { attemptId } : {}),
    ...(grade ? { grade } : {}),
    rubric: question.rubric.map(({ points, criterion }) => ({
      points,
      criterion,
    })),
  };
}
