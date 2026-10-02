import { describe, expect, it } from 'vitest';
import type { Question } from '@ayc/content';
import { usableQuestions } from '../src/lib/practice-questions';

const base = { id: 'psychology-1.1-q01', topicId: '1.1', difficulty: 1, source: 'generated' } as const;

describe('usable questions for the practice page', () => {
  it('keeps a well-formed multiple-choice item', () => {
    const question: Question = {
      ...base,
      kind: 'mcq',
      stem: 'Which branch of the nervous system carries signals to muscles?',
      options: [
        { key: 'A', text: 'Somatic', rationale: 'Motor neurons run this system.' },
        { key: 'B', text: 'Autonomic', rationale: 'This governs glands and viscera.' },
        { key: 'C', text: 'Enteric', rationale: 'This controls the gut.' },
        { key: 'D', text: 'Limbic', rationale: 'This is not a peripheral division.' },
      ],
      answer: 'A',
    };
    const usable = usableQuestions([question]);
    expect(usable).toHaveLength(1);
    expect(usable[0]).toMatchObject({ kind: 'mcq', answer: 'A', id: 'psychology-1.1-q01' });
  });

  it('drops a multiple-choice item with no answer key rather than rendering an unmarkable question', () => {
    const options = [{ key: 'A', text: 'One', rationale: 'Because.' }];
    expect(usableQuestions([{ ...base, kind: 'mcq', stem: 'Stem', options }])).toEqual([]);
    expect(usableQuestions([{ ...base, kind: 'mcq', stem: 'Stem', options, answer: 'A' }])).toHaveLength(1);
    expect(usableQuestions([{ ...base, kind: 'mcq', stem: 'Stem', answer: 'A' }])).toEqual([]);
  });

  it('drops a free-response item with no rubric', () => {
    expect(usableQuestions([{ ...base, kind: 'frq', stem: 'Explain the process.' }])).toEqual([]);
    const withRubric = usableQuestions([{
      ...base, kind: 'frq', stem: 'Explain the process.',
      rubric: [{ points: 2, criterion: 'Names the structure.' }, { points: 1, criterion: 'Describes the role.' }],
    }]);
    expect(withRubric).toHaveLength(1);
    expect(withRubric[0]).toMatchObject({ kind: 'frq' });
  });

  it('preserves bank order', () => {
    const questions: Question[] = [
      { ...base, id: 'a', kind: 'frq', stem: 's1', rubric: [{ points: 1, criterion: 'c' }] },
      { ...base, id: 'b', kind: 'mcq', stem: 's2', answer: 'B', options: [{ key: 'B', text: 't', rationale: 'r' }] },
      { ...base, id: 'c', kind: 'mcq', stem: 's3' },
      { ...base, id: 'd', kind: 'mcq', stem: 's4', answer: 'A', options: [{ key: 'A', text: 't', rationale: 'r' }] },
    ];
    expect(usableQuestions(questions).map((q) => q.id)).toEqual(['a', 'b', 'd']);
  });

  it('returns nothing for an empty bank', () => {
    expect(usableQuestions([])).toEqual([]);
  });
});