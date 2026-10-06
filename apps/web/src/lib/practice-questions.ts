import type { Question } from '@ayc/content';
import type {
  FrqGradeDisplay,
  PracticeQuestion,
  Reveal,
} from '@/components/PracticeSet';

export type McqPracticeQuestion = Omit<
  Extract<PracticeQuestion, { kind: 'mcq' }>,
  'difficulty'
> &
  Pick<Question, 'difficulty'>;

/**
 * Keeps only questions the practice page can actually mark, and strips everything
 * that would give the answer away. The client type has no `answer`, no per-option
 * rationale and no `rubric`; those travel only in the POST /api/attempts response
 * (see `revealFor`). The content schema makes `answer` and `rubric` optional, so a
 * multiple-choice item with no key or a free-response item with no rubric is dropped
 * here rather than rendered as a question the student cannot finish. `content:check`
 * already rejects those files, so this is a guard at the boundary, not a repair.
 */
export function usableQuestions(questions: Question[]): PracticeQuestion[] {
  return questions.flatMap((question): PracticeQuestion[] => {
    const base = {
      id: question.id,
      stem: question.stem,
      difficulty: question.difficulty,
    };
    if (question.kind === 'mcq') {
      if (
        !question.options ||
        question.options.length === 0 ||
        !question.answer
      )
        return [];
      return [
        {
          ...base,
          kind: 'mcq',
          options: question.options.map(({ key, text }) => ({ key, text })),
        },
      ];
    }
    if (!question.rubric || question.rubric.length === 0) return [];
    return [{ ...base, kind: 'frq' }];
  });
}

/**
 * The reveal for a saved attempt, built on the server from the bank. `correct` is the
 * server's own verdict for a multiple-choice answer. Returns null when the question
 * has nothing to reveal (no key, or no rubric).
 */
export function revealFor(
  question: Question,
  correct: boolean | null,
  attemptId?: string,
  grade?: FrqGradeDisplay | null,
): Reveal | null {
  if (question.kind === 'mcq') {
    if (!question.options || !question.answer || correct === null) return null;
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
  if (!question.rubric || question.rubric.length === 0) return null;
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
