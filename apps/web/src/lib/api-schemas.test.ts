import { describe, expect, it } from 'vitest';
import {
  attemptRequestSchema,
  attemptResponseSchema,
  emptyRequestSchema,
  mockExamCreateRequestSchema,
  mockAnswerRequestSchema,
  tutorChatRequestSchema,
  uuidSchema,
} from './api-schemas';

describe('shared API request schemas', () => {
  it('rejects malformed attempt responses before client state uses them', () => {
    expect(
      attemptResponseSchema.safeParse({
        ok: true,
        status: 'in_progress',
        review: 'created',
        correct: true,
        attemptId: '82d0052e-0fb3-48ca-bbc2-6488e9cdbb96',
        reveal: {
          kind: 'mcq',
          correct: true,
          answer: 'A',
          rationales: { A: 'The correct explanation.' },
        },
      }).success,
    ).toBe(true);
    expect(
      attemptResponseSchema.safeParse({
        ok: true,
        reveal: { kind: 'mcq', correct: true },
      }).success,
    ).toBe(false);
  });

  it('validates attempt payloads without accepting unknown answer shapes', () => {
    expect(
      attemptRequestSchema.safeParse({
        course: 'biology',
        topicId: '1.1',
        questionId: 'biology-1.1-q01',
        answer: 'A',
        sequence: 1,
      }).success,
    ).toBe(true);
    expect(
      attemptRequestSchema.safeParse({ course: 'biology', answer: 'A' })
        .success,
    ).toBe(false);
  });

  it('applies mock defaults and enforces unit scope', () => {
    expect(
      mockExamCreateRequestSchema.parse({ course: 'biology' }),
    ).toMatchObject({
      kind: 'mock',
      length: 'full',
    });
    expect(
      mockExamCreateRequestSchema.safeParse({ course: 'biology', kind: 'unit' })
        .success,
    ).toBe(false);
    expect(
      mockExamCreateRequestSchema.safeParse({
        course: 'biology',
        kind: 'unit',
        unit: 2,
      }).success,
    ).toBe(true);
  });

  it('shares one UUID validator and rejects non-empty submit payloads', () => {
    expect(
      uuidSchema.safeParse('82d0052e-0fb3-48ca-bbc2-6488e9cdbb96').success,
    ).toBe(true);
    expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(emptyRequestSchema.safeParse({}).success).toBe(true);
    expect(emptyRequestSchema.safeParse({ submit: true }).success).toBe(false);
  });

  it('validates mock answers', () => {
    expect(
      mockAnswerRequestSchema.safeParse({
        questionId: 'biology-1.1-q01',
        answer: 'A',
        sequence: 1,
      }).success,
    ).toBe(true);
    expect(
      mockAnswerRequestSchema.safeParse({
        questionId: 'biology-1.1-q01',
        answer: 'a'.repeat(20_001),
        sequence: 1,
      }).success,
    ).toBe(false);
    expect(
      mockAnswerRequestSchema.safeParse({
        questionId: 'biology-1.1-q01',
        answer: 'A',
      }).success,
    ).toBe(false);
  });

  it('validates tutor chat bodies and rejects invalid or unknown fields', () => {
    const validTutorRequest = {
      course: 'biology',
      topicId: '1.1',
      mode: 'explain',
      message: 'Help me understand this topic.',
    };
    expect(tutorChatRequestSchema.safeParse(validTutorRequest).success).toBe(
      true,
    );
    expect(
      tutorChatRequestSchema.safeParse({ ...validTutorRequest, mode: 'wrong' })
        .success,
    ).toBe(false);
    expect(
      tutorChatRequestSchema.safeParse({ ...validTutorRequest, message: '  ' })
        .success,
    ).toBe(false);
    expect(
      tutorChatRequestSchema.safeParse({ ...validTutorRequest, extra: true })
        .success,
    ).toBe(false);
    expect(
      tutorChatRequestSchema.safeParse({
        ...validTutorRequest,
        threadId: 'not-a-uuid',
      }).success,
    ).toBe(false);
  });
});
