import { describe, expect, it } from 'vitest';
import type { Question } from '@ayc/content';
import { revealFor, usableQuestions } from '../src/lib/practice-questions';

const base = {
  id: 'psychology-1.1-q01',
  topicId: '1.1',
  difficulty: 1,
  source: 'generated',
} as const;

describe('usable questions for the practice page', () => {
  it('keeps a well-formed multiple-choice item', () => {
    const question: Question = {
      ...base,
      kind: 'mcq',
      stem: 'Which branch of the nervous system carries signals to muscles?',
      options: [
        {
          key: 'A',
          text: 'Somatic',
          rationale: 'Motor neurons run this system.',
        },
        {
          key: 'B',
          text: 'Autonomic',
          rationale: 'This governs glands and viscera.',
        },
        { key: 'C', text: 'Enteric', rationale: 'This controls the gut.' },
        {
          key: 'D',
          text: 'Limbic',
          rationale: 'This is not a peripheral division.',
        },
      ],
      answer: 'A',
    };
    const usable = usableQuestions([question]);
    expect(usable).toHaveLength(1);
    expect(usable[0]).toMatchObject({ kind: 'mcq', id: 'psychology-1.1-q01' });
  });

  it('drops a multiple-choice item with no answer key rather than rendering an unmarkable question', () => {
    const options = [{ key: 'A', text: 'One', rationale: 'Because.' }];
    expect(
      usableQuestions([{ ...base, kind: 'mcq', stem: 'Stem', options }]),
    ).toEqual([]);
    expect(
      usableQuestions([
        { ...base, kind: 'mcq', stem: 'Stem', options, answer: 'A' },
      ]),
    ).toHaveLength(1);
    expect(
      usableQuestions([{ ...base, kind: 'mcq', stem: 'Stem', answer: 'A' }]),
    ).toEqual([]);
  });

  it('drops a free-response item with no rubric', () => {
    expect(
      usableQuestions([{ ...base, kind: 'frq', stem: 'Explain the process.' }]),
    ).toEqual([]);
    const withRubric = usableQuestions([
      {
        ...base,
        kind: 'frq',
        stem: 'Explain the process.',
        rubric: [
          { points: 2, criterion: 'Names the structure.' },
          { points: 1, criterion: 'Describes the role.' },
        ],
      },
    ]);
    expect(withRubric).toHaveLength(1);
    expect(withRubric[0]).toMatchObject({ kind: 'frq' });
  });

  it('preserves bank order', () => {
    const questions: Question[] = [
      {
        ...base,
        id: 'a',
        kind: 'frq',
        stem: 's1',
        rubric: [{ points: 1, criterion: 'c' }],
      },
      {
        ...base,
        id: 'b',
        kind: 'mcq',
        stem: 's2',
        answer: 'B',
        options: [{ key: 'B', text: 't', rationale: 'r' }],
      },
      { ...base, id: 'c', kind: 'mcq', stem: 's3' },
      {
        ...base,
        id: 'd',
        kind: 'mcq',
        stem: 's4',
        answer: 'A',
        options: [{ key: 'A', text: 't', rationale: 'r' }],
      },
    ];
    expect(usableQuestions(questions).map((q) => q.id)).toEqual([
      'a',
      'b',
      'd',
    ]);
  });

  it('returns nothing for an empty bank', () => {
    expect(usableQuestions([])).toEqual([]);
  });

  it('ships no answer key, rationale or rubric in the client payload', () => {
    const questions: Question[] = [
      {
        ...base,
        kind: 'mcq',
        stem: 'Stem',
        options: [
          { key: 'A', text: 'Opt A', rationale: 'SECRET-RATIONALE-A' },
          { key: 'B', text: 'Opt B', rationale: 'SECRET-RATIONALE-B' },
        ],
        answer: 'A',
      },
      {
        ...base,
        id: 'f',
        kind: 'frq',
        stem: 'Explain.',
        rubric: [{ points: 1, criterion: 'SECRET-CRITERION' }],
      },
    ];
    const payload = usableQuestions(questions);
    expect(payload).toHaveLength(2);
    const json = JSON.stringify(payload);
    expect(json).not.toContain('SECRET');
    for (const item of payload) {
      expect(item).not.toHaveProperty('answer');
      expect(item).not.toHaveProperty('rubric');
      expect(item).not.toHaveProperty('rationale');
    }
    for (const option of (payload[0] as { options: object[] }).options) {
      expect(Object.keys(option).sort()).toEqual(['key', 'text']);
    }
  });

  it('builds the reveal on the server from the bank', () => {
    const mcq: Question = {
      ...base,
      kind: 'mcq',
      stem: 'Stem',
      answer: 'B',
      options: [
        { key: 'A', text: 'a', rationale: 'ra' },
        { key: 'B', text: 'b', rationale: 'rb' },
      ],
    };
    expect(revealFor(mcq, false)).toEqual({
      kind: 'mcq',
      correct: false,
      answer: 'B',
      rationales: { A: 'ra', B: 'rb' },
    });
    const frq: Question = {
      ...base,
      kind: 'frq',
      stem: 's',
      rubric: [{ points: 1, criterion: 'c' }],
    };
    expect(revealFor(frq, null)).toEqual({
      kind: 'frq',
      rubric: [{ points: 1, criterion: 'c' }],
    });
  });
});
