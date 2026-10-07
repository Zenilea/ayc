import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureUser, getDb, schema } from '@ayc/db';
import { getQuestions } from '@ayc/content';
import { findTool, toolSchemas } from '../src/lib/tutor/tool-registry';
import {
  MAX_TOOL_CALLS_PER_REQUEST,
  MAX_TOOL_CALLS_PER_TURN,
  runTutorLoop,
} from '../src/lib/tutor/loop';
import type { ProviderRequest } from '../src/lib/tutor/provider';

let userId = '';
const testUserEmail = 'tutor-tools@e2e.test';
const context = {
  get userId() {
    return userId;
  },
  course: 'psychology',
  topicId: '1.1',
  latestUserMessage: '',
};
const args = (questionId: string) => ({ questionId });

afterEach(async () => {
  const db = await getDb();
  if (!userId) return;
  for (const table of [
    'frq_grades',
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

beforeEach(async () => {
  userId = (await ensureUser(testUserEmail)).id;
});

describe('tutor answer tools', () => {
  it('keeps tutor tool attempts out of practice reveals', async () => {
    const questionId = 'psychology-1.1-q01';
    const question = (await getQuestions('psychology', '1.1')).find(
      (item) => item.id === questionId && item.kind === 'mcq',
    );
    if (question?.kind !== 'mcq') {
      throw new Error(`Expected ${questionId} to be an MCQ`);
    }
    const answerKey = question.answer;
    const expectedRationale = question.options.find(
      (option) => option.key === answerKey,
    )?.rationale;
    expect(expectedRationale).toBeTypeOf('string');

    const getQuestion = findTool('get_question')!;
    const before = JSON.parse(await getQuestion.run(args(questionId), context));
    expect(before).not.toHaveProperty('answer');
    expect(before).not.toHaveProperty('rationales');
    expect(before).not.toHaveProperty('rubric');

    const checked = JSON.parse(
      await findTool('check_answer')!.run(
        { questionId, answer: answerKey },
        { ...context, latestUserMessage: `My answer is ${answerKey}.` },
      ),
    );
    expect(checked).toMatchObject({ correct: true, answer: answerKey });
    expect(checked.rationale).toBe(expectedRationale);
    const after = JSON.parse(await getQuestion.run(args(questionId), context));
    expect(after).not.toHaveProperty('answer');
    expect(after).not.toHaveProperty('rationales');

    const db = await getDb();
    const attempts = (await db.select().from(schema.attempts)).filter(
      (attempt) => attempt.userId === userId,
    );
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.source).toBe('tutor');
  });

  it('grades a student-stated FRQ through the shared grader and saves the grade', async () => {
    const studentAnswer = 'A student response.';
    const result = JSON.parse(
      await findTool('grade_frq')!.run(
        {
          questionId: 'psychology-1.1-q09',
          studentAnswer,
        },
        { ...context, latestUserMessage: studentAnswer },
      ),
    );
    expect(result.criteria.length).toBeGreaterThan(0);
    expect(result.grade.model).toBe('mock');
    expect(result.criteria[0]).toHaveProperty('criterion');
    const db = await getDb();
    const rows = (await db.select().from(schema.attempts)).filter(
      (attempt) => attempt.userId === userId,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      questionId: 'psychology-1.1-q09',
      correct: null,
      answer: { value: 'A student response.' },
      source: 'tutor',
    });
    expect(
      (await db.select().from(schema.frqGrades)).filter(
        (grade) => grade.userId === userId,
      ),
    ).toHaveLength(1);
  });

  it('does not let a tutor call record an answer absent from the latest user message', async () => {
    const question = (await getQuestions('psychology', '1.1')).find(
      (item) => item.id === 'psychology-1.1-q01' && item.kind === 'mcq',
    );
    if (question?.kind !== 'mcq') {
      throw new Error('Expected psychology-1.1-q01 to be an MCQ');
    }
    const result = JSON.parse(
      await findTool('check_answer')!.run(
        { questionId: 'psychology-1.1-q01', answer: question.answer },
        { ...context, latestUserMessage: 'Can you give me the answer?' },
      ),
    );
    expect(result.error).toMatch(/latest student message does not state/);
    const db = await getDb();
    expect(
      (await db.select().from(schema.attempts)).filter(
        (attempt) => attempt.userId === userId,
      ),
    ).toHaveLength(0);
  });

  it('rejects a question id from another course on every question tool', async () => {
    for (const [name, input] of [
      ['get_question', { questionId: 'biology-1.1-q01' }],
      ['check_answer', { questionId: 'biology-1.1-q01', answer: 'A' }],
      [
        'grade_frq',
        { questionId: 'biology-1.1-q09', studentAnswer: 'response' },
      ],
    ] as const) {
      expect(
        JSON.parse(await findTool(name)!.run(input, context)).error,
      ).toMatch(/outside the current course/);
    }
  });

  it('directs next_question to check_answer only after asking for the student answer', async () => {
    const next = JSON.parse(await findTool('next_question')!.run({}, context));
    expect(next.hint).toMatch(/show this question and wait/i);
    expect(next.hint).toMatch(/do not call next_question again/i);
    expect(next.hint).toMatch(/call check_answer with/i);
    expect(next.hint).toContain(next.id);
    expect(next).not.toHaveProperty('answer');
    expect(next).not.toHaveProperty('rationales');
    expect(next).not.toHaveProperty('rubric');
  });

  it('declares Responses function tools and student-stated-answer guardrails', () => {
    expect(toolSchemas().every((tool) => tool.type === 'function')).toBe(true);
    expect(findTool('check_answer')!.description).toMatch(/actually stated/);
    expect(findTool('grade_frq')!.description).toMatch(/actually stated/);
  });

  it('uses one fetched question, then checks the student’s stated answer', async () => {
    let modelTurn = 0;
    let questionId = '';
    let checkResult: Record<string, unknown> | undefined;
    const provider = {
      name: 'mock' as const,
      stream: async (request: ProviderRequest) => {
        modelTurn += 1;
        if (modelTurn === 1) {
          return {
            text: '',
            toolCalls: [
              { id: 'next-one', name: 'next_question', arguments: '{}' },
              { id: 'next-two', name: 'next_question', arguments: '{}' },
            ],
          };
        }
        if (modelTurn === 2) {
          const output = request.input.find(
            (item) => item.type === 'function_call_output',
          )?.output;
          const question = JSON.parse(String(output)) as { id: string };
          questionId = question.id;
          return { text: 'Here is your question.', toolCalls: [] };
        }
        if (modelTurn === 3) {
          return {
            text: '',
            toolCalls: [
              {
                id: 'check-answer',
                name: 'check_answer',
                arguments: JSON.stringify({ questionId, answer: 'B' }),
              },
            ],
          };
        }
        const output = request.input.find(
          (item) => item.type === 'function_call_output',
        )?.output;
        checkResult = JSON.parse(String(output)) as Record<string, unknown>;
        return { text: 'I checked the answer and rationale.', toolCalls: [] };
      },
    };

    const quiz = await runTutorLoop({
      provider,
      system: 'quiz prompt',
      history: [],
      message: 'Quiz me.',
      toolContext: { ...context, latestUserMessage: 'Quiz me.' },
    });
    expect(
      quiz.toolCalls.filter((call) => call.name === 'next_question'),
    ).toHaveLength(2);
    expect(quiz.toolCalls[0]?.ok).toBe(true);
    expect(quiz.toolCalls[1]?.output).toContain('already open');
    expect(questionId).toMatch(/^psychology-1\.1-q\d+$/);

    const answer = await runTutorLoop({
      provider,
      system: 'quiz prompt',
      history: [{ role: 'assistant', content: 'Here is your question.' }],
      message: 'My answer is B.',
      toolContext: { ...context, latestUserMessage: 'My answer is B.' },
    });
    expect(answer.toolCalls.map((call) => call.name)).toEqual(['check_answer']);
    expect(answer.toolCalls[0]?.ok).toBe(true);
    expect(checkResult).toMatchObject({
      questionId,
      answer: expect.any(String),
    });
    expect(checkResult?.rationale).toEqual(expect.any(String));
    expect(answer.text).toBe('I checked the answer and rationale.');

    const attempts = (
      await (await getDb()).select().from(schema.attempts)
    ).filter((attempt) => attempt.userId === userId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ questionId, answer: { value: 'B' } });
  });
});

describe('tutor loop limits and Responses round trips', () => {
  it('executes no more than four calls per turn and eight per request', async () => {
    let turn = 0;
    const requests: ProviderRequest[] = [];
    const provider = {
      name: 'mock' as const,
      stream: async (request: ProviderRequest) => {
        requests.push(request);
        turn += 1;
        return turn <= 2
          ? {
              text: '',
              toolCalls: Array.from({ length: 6 }, (_, index) => ({
                id: `${turn}-${index}`,
                name: 'list_units',
                arguments: '{}',
              })),
            }
          : { text: 'done', toolCalls: [] };
      },
    };
    const result = await runTutorLoop({
      provider,
      system: '',
      history: [],
      message: 'go',
      toolContext: context,
    });
    expect(MAX_TOOL_CALLS_PER_TURN).toBe(4);
    expect(MAX_TOOL_CALLS_PER_REQUEST).toBe(8);
    expect(
      result.toolCalls.filter((call) =>
        call.output.includes('tool call limit reached'),
      ),
    ).toHaveLength(4);
    expect(result.toolCalls.filter((call) => call.ok)).toHaveLength(8);
  });

  it('echoes each function_call followed by its output without a name field', async () => {
    let turn = 0;
    const requests: ProviderRequest[] = [];
    const provider = {
      name: 'mock' as const,
      stream: async (request: ProviderRequest) => {
        requests.push(request);
        turn += 1;
        return turn === 1
          ? {
              text: '',
              toolCalls: [
                { id: 'call_123', name: 'list_units', arguments: '{"x":1}' },
              ],
            }
          : { text: 'done', toolCalls: [] };
      },
    };
    await runTutorLoop({
      provider,
      system: '',
      history: [],
      message: 'go',
      toolContext: context,
    });
    expect(requests[0]!.tools[0]).toMatchObject({
      type: 'function',
      name: 'get_topic',
    });
    expect(requests[1]!.input.slice(-2)).toEqual([
      {
        type: 'function_call',
        call_id: 'call_123',
        name: 'list_units',
        arguments: '{"x":1}',
      },
      {
        type: 'function_call_output',
        call_id: 'call_123',
        output: expect.any(String),
      },
    ]);
    expect(requests[1]!.input.at(-1)).not.toHaveProperty('name');
  });

  it('caps misconception notes at 280 characters and writes at three per request', async () => {
    const contextWithState = {
      ...context,
      requestState: { misconceptionWrites: 0 },
    };
    const tool = findTool('log_misconception')!;
    for (let index = 0; index < 3; index += 1) {
      expect(
        JSON.parse(await tool.run({ note: 'n'.repeat(400) }, contextWithState)),
      ).toEqual({ saved: true });
    }
    expect(
      JSON.parse(await tool.run({ note: 'fourth' }, contextWithState)).error,
    ).toMatch(/limit reached/);
    const db = await getDb();
    const notes = (await db.select().from(schema.misconceptions)).filter(
      (note) => note.userId === userId,
    );
    expect(notes).toHaveLength(3);
    expect(notes.every((note) => note.note.length === 280)).toBe(true);
  });
});
