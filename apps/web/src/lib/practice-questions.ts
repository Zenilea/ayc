import type { Question } from '@ayc/content';
import type { PracticeQuestion } from '@/components/PracticeSet';

/**
 * Keeps only questions the practice page can actually mark. The content schema makes
 * `answer` and `rubric` optional, so a multiple-choice item with no key or a
 * free-response item with no rubric is dropped here rather than rendered as a
 * question the student cannot finish. `content:check` already rejects those files,
 * so this is a guard at the boundary, not a repair.
 */
export function usableQuestions(questions: Question[]): PracticeQuestion[] {
  return questions.flatMap((question): PracticeQuestion[] => {
    const base = { id: question.id, stem: question.stem, difficulty: question.difficulty };
    if (question.kind === 'mcq') {
      if (!question.options || question.options.length === 0 || !question.answer) return [];
      return [{ ...base, kind: 'mcq', options: question.options, answer: question.answer }];
    }
    if (!question.rubric || question.rubric.length === 0) return [];
    return [{ ...base, kind: 'frq', rubric: question.rubric }];
  });
}