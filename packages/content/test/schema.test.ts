import { describe, expect, it } from 'vitest';
import {
  assertUniqueFlashcardIds,
  CourseSchema,
  QuestionSchema,
  TopicSchema,
} from '../src/schema.js';
const exam = {
  date: '2027-05-03',
  session: 'afternoon',
  sourceUrl:
    'https://apcentral.collegeboard.org/exam-administration-ordering-scores/exam-dates',
};
const mockExam = {
  mcqCount: 60,
  minutes: 90,
  mcqWeight: 0.5,
  frq: { count: 6, minutes: 90, weight: 0.5 },
  sourceUrl: 'https://apcentral.collegeboard.org/courses/ap-biology/exam',
  scoreBands: [
    { minRatio: 0, score: 1 },
    { minRatio: 0.3, score: 2 },
    { minRatio: 0.45, score: 3 },
    { minRatio: 0.6, score: 4 },
    { minRatio: 0.75, score: 5 },
  ],
};
const course = {
  slug: 'biology',
  title: 'AP Biology',
  accent: 'green',
  exam,
  mockExam,
  units: [],
};
describe('content schemas', () => {
  it('rejects a missing or malformed exam date', () => {
    expect(CourseSchema.safeParse({ ...course, exam: undefined }).success).toBe(
      false,
    );
    for (const date of [
      '2027-5-3',
      '2027-02-30',
      '2027-13-01',
      'May 3 2027',
      '',
    ]) {
      expect(
        CourseSchema.safeParse({ ...course, exam: { ...exam, date } }).success,
        date,
      ).toBe(false);
    }
    expect(
      CourseSchema.safeParse({
        ...course,
        exam: { ...exam, session: 'evening' },
      }).success,
    ).toBe(false);
    expect(
      CourseSchema.safeParse({
        ...course,
        exam: { ...exam, sourceUrl: 'nope' },
      }).success,
    ).toBe(false);
    expect(CourseSchema.safeParse(course).success).toBe(true);
  });
  it('accepts a course and rejects invalid accent', () => {
    expect(
      CourseSchema.safeParse({
        slug: 'biology',
        title: 'AP Biology',
        accent: 'green',
        exam,
        mockExam,
        units: [{ number: 1, title: 'Chemistry' }],
      }).success,
    ).toBe(true);
    expect(
      CourseSchema.safeParse({
        slug: 'biology',
        title: 'AP Biology',
        accent: 'red',
        exam,
        mockExam,
        units: [],
      }).success,
    ).toBe(false);
  });
  it('rejects invalid mock exam formats', () => {
    for (const invalid of [
      { ...mockExam, mcqCount: 0 },
      { ...mockExam, minutes: -1 },
      { ...mockExam, frq: { ...mockExam.frq, weight: 0.4 } },
      { ...mockExam, sourceUrl: 'not-a-url' },
    ]) {
      expect(
        CourseSchema.safeParse({ ...course, mockExam: invalid }).success,
      ).toBe(false);
    }
  });
  it('accepts topic and question records', () => {
    expect(
      TopicSchema.safeParse({
        id: '1.2',
        title: 'Topic',
        objectives: [],
        cedUrl: 'https://example.com',
        keyIdeas: [],
        videos: [],
        practice: { official: [] },
      }).success,
    ).toBe(true);
    expect(
      QuestionSchema.safeParse({
        id: 'q1',
        topicId: '1.2',
        kind: 'mcq',
        stem: 'Which?',
        options: [{ key: 'A', text: 'Answer', rationale: 'Correct: Right.' }],
        answer: 'A',
        difficulty: 2,
        source: 'generated',
      }).success,
    ).toBe(true);
    expect(
      QuestionSchema.safeParse({
        id: 'q2',
        topicId: '1.2',
        kind: 'frq',
        stem: 'Explain.',
        rubric: [{ points: 1, criterion: 'Evidence' }],
        difficulty: 2,
        source: 'generated',
      }).success,
    ).toBe(true);
  });
  it('requires the fields for the selected question kind', () => {
    const base = {
      id: 'q1',
      topicId: '1.2',
      stem: 'Which?',
      difficulty: 2,
      source: 'generated',
    };
    expect(QuestionSchema.safeParse({ ...base, kind: 'mcq' }).success).toBe(
      false,
    );
    expect(
      QuestionSchema.safeParse({
        ...base,
        kind: 'mcq',
        options: [{ key: 'A', text: 'Answer', rationale: 'Correct: Right.' }],
      }).success,
    ).toBe(false);
    expect(QuestionSchema.safeParse({ ...base, kind: 'frq' }).success).toBe(
      false,
    );
  });
  it('accepts the optional plain-text lesson and worked example shape', () => {
    const topic = {
      id: '1.1',
      title: 'Water',
      objectives: [],
      cedUrl: 'https://example.com',
      keyIdeas: [],
      videos: [],
      practice: { official: [] },
    };
    const lesson = {
      explanation: 'Water is polar.\n\nHydrogen bonds connect molecules.',
      example: {
        prompt: 'Why does water resist temperature change?',
        solution: 'Hydrogen bonds absorb energy as they break.',
      },
    };
    expect(TopicSchema.safeParse({ ...topic, lesson }).success).toBe(true);
    expect(
      TopicSchema.safeParse({
        ...topic,
        lesson: { ...lesson, example: { prompt: '', solution: 'Answer' } },
      }).success,
    ).toBe(false);
  });
  it('validates flashcard ids, lengths, and course-wide uniqueness', () => {
    const topic = {
      id: '1.2',
      title: 'Topic',
      objectives: [],
      cedUrl: 'https://example.com',
      keyIdeas: [],
      videos: [],
      practice: { official: [] },
    };
    const card = {
      id: '1.2-water',
      front: 'Why is water polar?',
      back: 'Its bonds share electrons unequally.',
    };
    expect(
      TopicSchema.safeParse({ ...topic, flashcards: [card] }).success,
    ).toBe(true);
    expect(
      TopicSchema.safeParse({
        ...topic,
        flashcards: [{ ...card, id: '1.3-water' }],
      }).success,
    ).toBe(false);
    expect(
      TopicSchema.safeParse({
        ...topic,
        flashcards: [{ ...card, id: '1.2-Upper' }],
      }).success,
    ).toBe(false);
    expect(
      TopicSchema.safeParse({ ...topic, flashcards: [{ ...card, front: '' }] })
        .success,
    ).toBe(false);
    expect(
      TopicSchema.safeParse({
        ...topic,
        flashcards: [{ ...card, front: 'x'.repeat(201) }],
      }).success,
    ).toBe(false);
    expect(
      TopicSchema.safeParse({
        ...topic,
        flashcards: [{ ...card, back: 'x'.repeat(401) }],
      }).success,
    ).toBe(false);
    expect(
      TopicSchema.safeParse({
        ...topic,
        flashcards: Array.from({ length: 13 }, (_, index) => ({
          ...card,
          id: `1.2-${index}`,
        })),
      }).success,
    ).toBe(false);
    const parsed = TopicSchema.parse({ ...topic, flashcards: [card] });
    expect(() => assertUniqueFlashcardIds([parsed, parsed])).toThrow(
      /Duplicate flashcard id/,
    );
  });
});
