import { getQuestions, z } from '@ayc/content';
import { findTool } from './tool-registry';
import { statedOptionKey } from './tool-helpers';
import type { ToolContext } from './tool-types';

const pendingMetadataSchema = z
  .object({ pendingQuestionId: z.string().min(1).nullable() })
  .passthrough();

const questionOutputSchema = z.object({ id: z.string().min(1) }).passthrough();

const answerOutputSchema = z
  .object({
    questionId: z.string().min(1),
    correct: z.boolean(),
    answer: z.string().min(1),
    rationale: z.string().optional(),
  })
  .passthrough();

const errorOutputSchema = z.object({ error: z.string().min(1) }).passthrough();

export type PendingQuestionHistoryTurn = {
  role: 'user' | 'assistant';
  toolResults?: unknown;
};

export type PendingAnswerCheck = {
  questionId: string;
  answer: string;
  output: string;
};

export type ParsedTutorToolOutput =
  | { kind: 'question'; questionId: string }
  | {
      kind: 'answer';
      questionId: string;
      correct: boolean;
      answer: string;
      rationale?: string;
    }
  | { kind: 'error'; message: string };

type TutorToolResult = {
  name: string;
  ok: boolean;
  output: string;
};

/** Read the pending MCQ id saved on the latest assistant turn, if any. */
export function pendingQuestionFrom(
  history: PendingQuestionHistoryTurn[],
): string | null {
  const latestAssistant = [...history]
    .reverse()
    .find((turn) => turn.role === 'assistant');
  const metadata = pendingMetadataSchema.safeParse(
    latestAssistant?.toolResults,
  );
  return metadata.success ? metadata.data.pendingQuestionId : null;
}

/** Parse the JSON returned by tutor tools into the supported result shapes. */
export function parseTutorToolOutput(
  output: string,
): ParsedTutorToolOutput | null {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    return null;
  }

  const answer = answerOutputSchema.safeParse(value);
  if (answer.success) return { kind: 'answer', ...answer.data };

  const question = questionOutputSchema.safeParse(value);
  if (question.success)
    return { kind: 'question', questionId: question.data.id };

  const error = errorOutputSchema.safeParse(value);
  if (error.success) return { kind: 'error', message: error.data.error };

  return null;
}

/** Check a uniquely stated option against the pending bank question. */
export async function precheckPendingAnswer(input: {
  courseSlug: string;
  topicId: string;
  message: string;
  pendingId: string | null;
  toolContext: ToolContext;
}): Promise<{
  precheckedAnswer: PendingAnswerCheck | undefined;
  note: string | null;
}> {
  const { courseSlug, topicId, message, pendingId, toolContext } = input;
  if (!pendingId) return { precheckedAnswer: undefined, note: null };

  const question = (await getQuestions(courseSlug, topicId)).find(
    (item) => item.id === pendingId && item.kind === 'mcq',
  );
  const statedOptions =
    question?.kind === 'mcq'
      ? question.options.filter(({ key }) => statedOptionKey(message, key))
      : undefined;
  if (question?.kind !== 'mcq' || statedOptions?.length !== 1)
    return { precheckedAnswer: undefined, note: null };

  const answer = statedOptions[0]!.key;
  const check = findTool('check_answer');
  if (!check) return { precheckedAnswer: undefined, note: null };

  const output = await check.run(
    { questionId: pendingId, answer },
    toolContext,
  );
  const result = parseTutorToolOutput(output);
  if (!result || result.kind !== 'answer' || result.questionId !== pendingId)
    return { precheckedAnswer: undefined, note: null };

  const note = [
    `Server-checked practice answer for question ${pendingId}.`,
    `The student chose ${answer}; the answer key is ${result.answer}.`,
    `Correct: ${result.correct ? 'yes' : 'no'}.`,
    `Rationale: ${result.rationale ?? 'No rationale is available.'}`,
    'Base your feedback on this result.',
  ].join(' ');
  return {
    precheckedAnswer: { questionId: pendingId, answer, output },
    note,
  };
}

/** Keep an open question unless this turn answered it or fetched another one. */
export function nextPendingQuestionId(
  toolCalls: TutorToolResult[],
  pendingId: string | null,
  precheckedAnswer: PendingAnswerCheck | undefined,
): string | null {
  const nextQuestion = toolCalls.find(
    (call) =>
      call.ok &&
      (call.name === 'next_question' || call.name === 'get_question') &&
      parseTutorToolOutput(call.output)?.kind === 'question',
  );
  if (nextQuestion) {
    const parsed = parseTutorToolOutput(nextQuestion.output);
    if (parsed?.kind === 'question') return parsed.questionId;
  }

  const checkedPending =
    precheckedAnswer?.questionId === pendingId ||
    toolCalls.some((call) => {
      if (call.name !== 'check_answer' || !call.ok) return false;
      const parsed = parseTutorToolOutput(call.output);
      return parsed?.kind === 'answer' && parsed.questionId === pendingId;
    });
  return checkedPending ? null : pendingId;
}

/** Add a compact reminder so later model turns can refer to the same question. */
export function pendingQuestionNote(pendingId: string): string {
  return [
    `Pending practice question id: ${pendingId}.`,
    'Keep this question open and do not fetch another.',
    'If the student has not clearly selected an option, ask.',
  ].join(' ');
}
