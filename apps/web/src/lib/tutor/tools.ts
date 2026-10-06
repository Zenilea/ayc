import {
  getCourse,
  getCourseTopics,
  getQuestions,
  getStimuli,
  getTopic,
  unitOf,
} from '@ayc/content';
import {
  countFrqGradesSince,
  latestAttempts,
  logMisconception,
  saveFrqGrade,
  type AycDb,
} from '@ayc/db';
import { recordAnswer } from '@/lib/attempts';
import { gradeFrq } from '@/lib/grading';

export type ToolContext = {
  userId: string;
  course: string;
  topicId: string;
  latestUserMessage?: string;
  pendingQuestionId?: string;
  precheckedAnswer?: { questionId: string; answer: string; output: string };
  db?: AycDb;
  requestState?: { misconceptionWrites: number };
};

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<string>;
};

const questionIdPattern = /^([a-z0-9-]+)-(\d+\.\d+)-q\d+$/;

function json(value: unknown): string {
  return JSON.stringify(value);
}
function statedInLatestMessage(message: string, candidate: string) {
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
  return new RegExp(
    `(?:\\b(?:answer|option|choice)\\s*(?:is|:)?\\s*${escape}\\b|\\b(?:choose|chose|pick|picked|select|selected)\\s+${escape}\\b)`,
    'i',
  ).test(message);
}
const noArguments = {
  type: 'object',
  properties: {},
  additionalProperties: false,
};
function topicIdArgument(description: string) {
  return {
    type: 'object',
    properties: { topicId: { type: 'string', description } },
    additionalProperties: false,
  };
}

async function questionFor(questionId: string, context: ToolContext) {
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

async function hasAttempt(
  questionId: string,
  topicId: string,
  context: ToolContext,
) {
  return (
    await latestAttempts(context.userId, context.course, topicId, context.db)
  ).some((attempt) => attempt.questionId === questionId);
}

export const TOOLS: ToolSpec[] = [
  {
    name: 'get_topic',
    description:
      'Read the objectives and key ideas for a topic in the current course. Topics are numbered unit.topic.',
    parameters: topicIdArgument(
      'Topic id such as "1.3". Defaults to the topic on screen.',
    ),
    run: async (args, context) => {
      const topicId =
        typeof args.topicId === 'string' ? args.topicId : context.topicId;
      const course = await getCourse(context.course);
      if (!course) return json({ error: `Unknown course ${context.course}` });
      const topic = await getTopic(course, topicId);
      if (!topic) return json({ error: `Unknown topic ${topicId}` });
      return json({
        topicId: topic.id,
        title: topic.title,
        objectives: topic.objectives,
        keyIdeas: topic.keyIdeas,
        officialPractice: topic.practice.official.map((link) => link.label),
      });
    },
  },
  {
    name: 'get_question',
    description:
      'Read a question in the current course. Keyed answer, rationales, and rubric are included only after the student has attempted it.',
    parameters: {
      type: 'object',
      properties: {
        questionId: {
          type: 'string',
          description: 'Question id in the current course.',
        },
      },
      required: ['questionId'],
      additionalProperties: false,
    },
    run: async (args, context) => {
      const questionId =
        typeof args.questionId === 'string' ? args.questionId : '';
      if (!questionId) return json({ error: 'questionId is required' });
      const found = await questionFor(questionId, context);
      if ('error' in found) return json({ error: found.error });
      const { question } = found;
      const result: Record<string, unknown> = {
        id: question.id,
        kind: question.kind,
        stem: question.stem,
        difficulty: question.difficulty,
        ...(found.stimulus ? { stimulus: found.stimulus } : {}),
        ...(question.kind === 'mcq'
          ? {
              options: question.options.map(({ key, text }) => ({ key, text })),
            }
          : {}),
      };
      if (await hasAttempt(question.id, question.topicId, context)) {
        if (question.kind === 'mcq') {
          result.answer = question.answer;
          result.rationales = question.options.map(({ key, rationale }) => ({
            key,
            rationale,
          }));
        } else {
          result.rubric = question.rubric;
        }
      }
      return json(result);
    },
  },
  {
    name: 'next_question',
    description:
      'Get one unanswered practice question from the current course, show it, and wait for the student’s answer. Do not call again before they answer.',
    parameters: {
      type: 'object',
      properties: {
        topicId: {
          type: 'string',
          description: 'Topic id. Defaults to the topic on screen.',
        },
        difficulty: { type: 'integer', description: '1 to 3. Defaults to 2.' },
      },
      additionalProperties: false,
    },
    run: async (args, context) => {
      const topicId =
        typeof args.topicId === 'string' ? args.topicId : context.topicId;
      const course = await getCourse(context.course);
      if (!course || !(await getTopic(course, topicId)))
        return json({ error: `Unknown topic ${topicId}` });
      const wanted = typeof args.difficulty === 'number' ? args.difficulty : 2;
      const questions = await getQuestions(course, topicId);
      const multipleChoice = questions.filter(
        (question) => question.kind === 'mcq',
      );
      if (multipleChoice.length === 0)
        return json({ error: `No practice questions for ${topicId}` });
      const seen = new Set(
        (
          await latestAttempts(
            context.userId,
            context.course,
            topicId,
            context.db,
          )
        ).map((row) => row.questionId),
      );
      const unseen = multipleChoice.filter(
        (question) => !seen.has(question.id),
      );
      const atDifficulty = multipleChoice.filter(
        (question) => question.difficulty === wanted,
      );
      const question =
        unseen.find((item) => item.difficulty === wanted) ??
        unseen[0] ??
        atDifficulty[0] ??
        multipleChoice[0]!;
      const stimulus = question.stimulusId
        ? (await getStimuli(course)).find(
            (item) => item.id === question.stimulusId,
          )
        : undefined;
      return json({
        id: question.id,
        stem: question.stem,
        ...(stimulus ? { stimulus } : {}),
        difficulty: question.difficulty,
        alreadyAnswered: seen.has(question.id),
        options: question.options.map(({ key, text }) => ({ key, text })),
        hint: `Show this question and wait for the student’s answer. Do not call next_question again. When they answer, call check_answer with ${question.id} and their stated letter.`,
      });
    },
  },
  {
    name: 'check_answer',
    description:
      'Check and record an MCQ answer. Call only with an answer the student actually stated, never a guessed or model-supplied answer.',
    parameters: {
      type: 'object',
      properties: {
        questionId: { type: 'string' },
        answer: {
          type: 'string',
          description: 'The option key the student actually stated.',
        },
      },
      required: ['questionId', 'answer'],
      additionalProperties: false,
    },
    run: async (args, context) => {
      const questionId =
        typeof args.questionId === 'string' ? args.questionId : '';
      const answer = typeof args.answer === 'string' ? args.answer : '';
      if (!questionId || !answer)
        return json({
          error: 'check_answer needs questionId and the student’s answer',
        });
      const prechecked = context.precheckedAnswer;
      if (
        prechecked?.questionId === questionId &&
        prechecked.answer.toLowerCase() === answer.toLowerCase()
      ) {
        return prechecked.output;
      }
      const found = await questionFor(questionId, context);
      if ('error' in found) return json({ error: found.error });
      if (found.question.kind !== 'mcq')
        return json({ error: 'check_answer is for multiple-choice questions' });
      const question = found.question;
      const selectedOption = found.question.options.find(
        (option) => option.key.toLowerCase() === answer.toLowerCase(),
      );
      if (
        !statedOptionKey(context.latestUserMessage ?? '', answer) &&
        (!selectedOption ||
          !statedInLatestMessage(
            context.latestUserMessage ?? '',
            selectedOption.text,
          ))
      ) {
        return json({
          error:
            'The latest student message does not state that answer. Ask them to answer first.',
        });
      }
      try {
        const result = await recordAnswer({
          userId: context.userId,
          course: context.course,
          topicId: question.topicId,
          questionId,
          answer,
          source: 'tutor',
          db: context.db,
        });
        const keyedOption = question.options.find(
          (option) => option.key === question.answer,
        );
        return json({
          questionId,
          correct: result.correct,
          answer: question.answer,
          rationale: keyedOption?.rationale,
        });
      } catch (error) {
        return json({ error: (error as Error).message });
      }
    },
  },
  {
    name: 'grade_frq',
    description:
      'Grade a student free response with the shared grader, save the attempt and grade, then return each scored rubric criterion. Call only with text the student actually stated or wrote; never pass your own wording as theirs.',
    parameters: {
      type: 'object',
      properties: {
        questionId: { type: 'string' },
        studentAnswer: {
          type: 'string',
          description: 'The free-response text the student actually gave.',
        },
      },
      required: ['questionId', 'studentAnswer'],
      additionalProperties: false,
    },
    run: async (args, context) => {
      const questionId =
        typeof args.questionId === 'string' ? args.questionId : '';
      const studentAnswer =
        typeof args.studentAnswer === 'string' ? args.studentAnswer : '';
      if (!questionId || studentAnswer.trim().length === 0)
        return json({
          error: 'grade_frq needs the text the student actually wrote',
        });
      const found = await questionFor(questionId, context);
      if ('error' in found) return json({ error: found.error });
      if (found.question.kind !== 'frq')
        return json({ error: 'grade_frq is for free-response questions' });
      if (
        !statedInLatestMessage(context.latestUserMessage ?? '', studentAnswer)
      ) {
        return json({
          error:
            'The latest student message does not contain that response. Ask them to submit it first.',
        });
      }
      try {
        if (
          (await countFrqGradesSince(
            context.userId,
            new Date(Date.now() - 24 * 60 * 60 * 1000),
            context.db,
          )) >= 40
        ) {
          return json({
            error:
              'The daily limit of 40 AI grades has been reached. Try again tomorrow.',
          });
        }
        const grade = await gradeFrq({
          course: context.course,
          stem: found.question.stem,
          rubric: found.question.rubric,
          answer: studentAnswer,
        });
        const result = await recordAnswer({
          userId: context.userId,
          course: context.course,
          topicId: found.question.topicId,
          questionId,
          answer: studentAnswer,
          source: 'tutor',
          db: context.db,
        });
        const savedGrade = await saveFrqGrade(
          {
            attemptId: result.attempt.id,
            userId: context.userId,
            ...grade,
          },
          context.db,
        );
        return json({
          questionId,
          totalPoints: savedGrade.max,
          grade: savedGrade,
          criteria: found.question.rubric.map((criterion, index) => ({
            ...criterion,
            awarded: savedGrade.criteria[index]?.awarded ?? 0,
            feedback: savedGrade.criteria[index]?.feedback ?? '',
          })),
        });
      } catch {
        return json({
          error: 'The FRQ could not be graded and saved. Try again.',
        });
      }
    },
  },
  {
    name: 'log_misconception',
    description:
      'Record a sticking point from what the student said. Call only for a genuine student-stated misconception.',
    parameters: {
      type: 'object',
      properties: {
        note: {
          type: 'string',
          description: 'The sticking point, in the student’s own terms.',
        },
      },
      required: ['note'],
      additionalProperties: false,
    },
    run: async (args, context) => {
      const note =
        typeof args.note === 'string' ? args.note.trim().slice(0, 280) : '';
      if (!note) return json({ error: 'note is required' });
      if (!context.requestState)
        context.requestState = { misconceptionWrites: 0 };
      if (context.requestState.misconceptionWrites >= 3)
        return json({ error: 'misconception write limit reached' });
      context.requestState.misconceptionWrites += 1;
      await logMisconception(
        {
          userId: context.userId,
          course: context.course,
          topicId: context.topicId,
          note,
        },
        context.db,
      );
      return json({ saved: true });
    },
  },
  {
    name: 'list_units',
    description:
      'List the units in the current course, with how many practice topics each one has.',
    parameters: noArguments,
    run: async (_args, context) => {
      const course = await getCourse(context.course);
      if (!course) return json({ error: `Unknown course ${context.course}` });
      const topics = await getCourseTopics(course);
      const units = course.units.map((unit) => ({
        number: unit.number,
        title: unit.title,
        topicCount: topics.filter((topic) => unitOf(topic.id) === unit.number)
          .length,
      }));
      return json({ course: course.title, units });
    },
  },
];

/** Responses API function tools; executors do not serialize. */
export function toolSchemas(): Array<{
  type: 'function';
  name: string;
  description: string;
  parameters: unknown;
}> {
  return TOOLS.map(({ name, description, parameters }) => ({
    type: 'function',
    name,
    description,
    parameters,
  }));
}

export function findTool(name: string): ToolSpec | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** Parses model arguments; malformed JSON becomes an empty object for tool validation. */
export function parseToolArguments(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
