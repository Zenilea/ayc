import { getQuestions, getStimuli } from '@ayc/content';
import { latestAttempts, type AycDb } from '@ayc/db';

export type QuestionToolContext = {
  userId: string;
  course: string;
  db?: AycDb;
};

const questionIdPattern = /^([a-z0-9-]+)-(\d+\.\d+)-q\d+$/;

export function json(value: unknown): string {
  return JSON.stringify(value);
}

export function statedInLatestMessage(message: string, candidate: string) {
  const normalize = (text: string) =>
    text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  const stated = normalize(message);
  const answer = normalize(candidate);
  return answer.length > 0 && stated.includes(answer);
}

export function statedOptionKey(message: string, key: string) {
  const escape = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const normalized = message.trim();
  if (new RegExp(`^${escape}[.!?]?$`, 'i').test(normalized)) return true;
  const answerPhrase = String.raw`\b(?:answer|option|choice)\s*(?:is|:)?\s*${escape}\b`;
  const selectionPhrase = String.raw`\b(?:choose|chose|pick|picked|select|selected)\s+${escape}\b`;
  return new RegExp(`(?:${answerPhrase}|${selectionPhrase})`, 'i').test(
    message,
  );
}

export const noArguments = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};

export function topicIdArgument(description: string) {
  return {
    type: 'object',
    properties: { topicId: { type: 'string', description } },
    additionalProperties: false,
  };
}

export async function questionFor(
  questionId: string,
  context: QuestionToolContext,
) {
  const match = questionIdPattern.exec(questionId);
  if (!match)
    return { error: `${questionId} is not a bank question id` } as const;
  if (match[1] !== context.course)
    return { error: 'Question is outside the current course' } as const;
  const question = (await getQuestions(context.course, match[2]!)).find(
    (item) => item.id === questionId,
  );
  const stimulus = question?.stimulusId
    ? (await getStimuli(context.course)).find(
        (item) => item.id === question.stimulusId,
      )
    : undefined;
  return question
    ? ({ question, ...(stimulus ? { stimulus } : {}) } as const)
    : ({ error: `No question ${questionId}` } as const);
}

export async function hasAttempt(
  questionId: string,
  topicId: string,
  context: QuestionToolContext,
) {
  return (
    await latestAttempts(context.userId, context.course, topicId, context.db)
  ).some((attempt) => attempt.questionId === questionId);
}
