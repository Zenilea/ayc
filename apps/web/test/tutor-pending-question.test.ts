import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureUser, getDb, schema } from '@ayc/db';
import {
  nextPendingQuestionId,
  parseTutorToolOutput,
  pendingQuestionFrom,
  pendingQuestionNote,
  precheckPendingAnswer,
} from '../src/lib/tutor/pending-question';

const testEmail = 'tutor-pending-question@e2e.test';
const pendingId = 'biology-1.1-q01';
let userId = '';

beforeEach(async () => {
  userId = (await ensureUser(testEmail)).id;
});

afterEach(async () => {
  if (!userId) return;
  const db = await getDb();
  for (const table of [
    'attempts',
    'topic_progress',
    'review_cards',
    'misconceptions',
  ]) {
    await db.execute(`delete from ${table} where user_id = '${userId}'`);
  }
  await db.execute(`delete from users where id = '${userId}'`);
  userId = '';
});

describe('pending practice question helpers', () => {
  it('reads the most recent assistant pending-question metadata', () => {
    expect(
      pendingQuestionFrom([
        {
          role: 'assistant',
          toolResults: { pendingQuestionId: pendingId },
        },
        { role: 'user' },
      ]),
    ).toBe(pendingId);
    expect(
      pendingQuestionFrom([
        { role: 'assistant', toolResults: { pendingQuestionId: pendingId } },
        { role: 'assistant', toolResults: { pendingQuestionId: null } },
      ]),
    ).toBeNull();
    expect(pendingQuestionFrom([{ role: 'assistant', toolResults: [] }])).toBe(
      null,
    );
  });

  it('parses known tool outputs and rejects malformed or unknown values', () => {
    expect(parseTutorToolOutput(JSON.stringify({ id: pendingId }))).toEqual({
      kind: 'question',
      questionId: pendingId,
    });
    expect(
      parseTutorToolOutput(
        JSON.stringify({
          questionId: pendingId,
          correct: false,
          answer: 'A',
          rationale: 'Read the stem carefully.',
        }),
      ),
    ).toEqual({
      kind: 'answer',
      questionId: pendingId,
      correct: false,
      answer: 'A',
      rationale: 'Read the stem carefully.',
    });
    expect(parseTutorToolOutput('{broken')).toBeNull();
    expect(parseTutorToolOutput(JSON.stringify({ topicId: '1.1' }))).toBeNull();
  });

  it('checks a uniquely stated option with the server tool and grounds the note', async () => {
    const { precheckedAnswer, note } = await precheckPendingAnswer({
      courseSlug: 'biology',
      topicId: '1.1',
      message: 'My answer is B.',
      pendingId,
      toolContext: {
        userId,
        course: 'biology',
        topicId: '1.1',
        latestUserMessage: 'My answer is B.',
      },
    });

    expect(precheckedAnswer).toMatchObject({
      questionId: pendingId,
      answer: 'B',
    });
    const checked = parseTutorToolOutput(precheckedAnswer!.output);
    expect(checked?.kind).toBe('answer');
    expect(note).toContain(
      `Server-checked practice answer for question ${pendingId}`,
    );
    expect(note).toContain('answer key is');
    expect(note).toContain('Rationale:');
    expect(note).toContain('Base your feedback on this result.');
  });

  it('does not precheck an unclear message or a message naming multiple options', async () => {
    for (const message of ['not sure', 'It might be B or C.']) {
      const result = await precheckPendingAnswer({
        courseSlug: 'biology',
        topicId: '1.1',
        message,
        pendingId,
        toolContext: {
          userId,
          course: 'biology',
          topicId: '1.1',
          latestUserMessage: message,
        },
      });
      expect(result).toEqual({ precheckedAnswer: undefined, note: null });
    }

    const db = await getDb();
    expect(
      (await db.select().from(schema.attempts)).filter(
        (attempt) => attempt.userId === userId,
      ),
    ).toHaveLength(0);
  });

  it('retains or resolves pending state from answer-check tool results', () => {
    const answerOutput = JSON.stringify({
      questionId: pendingId,
      correct: true,
      answer: 'B',
      rationale: 'That matches the key.',
    });
    expect(
      nextPendingQuestionId(
        [
          {
            name: 'next_question',
            ok: true,
            output: JSON.stringify({ id: pendingId }),
          },
        ],
        null,
        undefined,
      ),
    ).toBe(pendingId);
    expect(nextPendingQuestionId([], pendingId, undefined)).toBe(pendingId);
    expect(
      nextPendingQuestionId(
        [{ name: 'check_answer', ok: true, output: answerOutput }],
        pendingId,
        undefined,
      ),
    ).toBeNull();
    expect(
      nextPendingQuestionId([], pendingId, {
        questionId: pendingId,
        answer: 'B',
        output: answerOutput,
      }),
    ).toBeNull();
  });

  it('writes a compact reminder for the tutor', () => {
    expect(pendingQuestionNote(pendingId)).toContain(pendingId);
    expect(pendingQuestionNote(pendingId)).toContain('do not fetch another');
  });
});
