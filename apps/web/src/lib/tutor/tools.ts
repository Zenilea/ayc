import { getCourse, getQuestions, getTopic, getTopics } from '@ayc/content';
import { latestAttempts, logMisconception, type AycDb } from '@ayc/db';

/**
 * The tools the tutor may call. The web app owns these because the bridge holds no
 * business logic and never opens the database: the model asks, this code decides.
 */
export type ToolContext = {
  userId: string;
  course: string;
  topicId: string;
  db?: AycDb;
};

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<string>;
};

/** Bank question ids are `<course>-<unit>.<topic>-q<nn>`, which is what lets a tool find its own bank. */
const questionIdPattern = /^([a-z0-9-]+)-(\d+\.\d+)-q\d+$/;

function json(value: unknown): string {
  return JSON.stringify(value);
}

const noArguments = { type: 'object', properties: {}, additionalProperties: false };

function topicIdArgument(description: string) {
  return {
    type: 'object',
    properties: { topicId: { type: 'string', description } },
    additionalProperties: false,
  };
}

export const TOOLS: ToolSpec[] = [
  {
    name: 'get_topic',
    description: 'Read the objectives and key ideas for a topic in the current course. Topics are numbered unit.topic.',
    parameters: topicIdArgument('Topic id such as "1.3". Defaults to the topic on screen.'),
    run: async (args, context) => {
      const topicId = typeof args.topicId === 'string' ? args.topicId : context.topicId;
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
    description: 'Read one practice question from the bank, including its options, keyed answer and rubric.',
    parameters: {
      type: 'object',
      properties: { questionId: { type: 'string', description: 'Question id such as "biology-1.1-q01".' } },
      additionalProperties: false,
    },
    run: async (args) => {
      const questionId = typeof args.questionId === 'string' ? args.questionId : '';
      if (!questionId) return json({ error: 'questionId is required' });
      const [, courseSlug, topicId] = questionIdPattern.exec(questionId) ?? [];
      if (!courseSlug || !topicId) return json({ error: `${questionId} is not a bank question id` });
      const question = (await getQuestions(courseSlug, topicId)).find((item) => item.id === questionId);
      if (!question) return json({ error: `No question ${questionId}` });
      return json({
        id: question.id,
        kind: question.kind,
        stem: question.stem,
        difficulty: question.difficulty,
        options: question.options?.map((option) => ({ key: option.key, text: option.text })),
        answer: question.answer,
        rubric: question.rubric,
      });
    },
  },
  {
    name: 'next_question',
    description: 'Get a practice question the student has not answered yet, so the tutor can quiz them with real bank items.',
    parameters: {
      type: 'object',
      properties: {
        topicId: { type: 'string', description: 'Topic id. Defaults to the topic on screen.' },
        difficulty: { type: 'integer', description: '1 to 3. Defaults to 2.' },
      },
      additionalProperties: false,
    },
    run: async (args, context) => {
      const topicId = typeof args.topicId === 'string' ? args.topicId : context.topicId;
      const wanted = typeof args.difficulty === 'number' ? args.difficulty : 2;
      const questions = await getQuestions(context.course, topicId);
      const multipleChoice = questions.filter((question) => question.kind === 'mcq');
      if (multipleChoice.length === 0) return json({ error: `No practice questions for ${topicId}` });

      const seen = new Set((await latestAttempts(context.userId, context.course, topicId, context.db)).map((row) => row.questionId));
      const unseen = multipleChoice.filter((question) => !seen.has(question.id));
      const atDifficulty = multipleChoice.filter((question) => question.difficulty === wanted);
      const question = unseen.find((item) => item.difficulty === wanted)
        ?? unseen[0]
        ?? atDifficulty[0]
        ?? multipleChoice[0];

      // The keyed answer and rationales are withheld on purpose. This tool exists so
      // the tutor can ask a question, and returning the key would let it quiz the
      // student out of an answer it already has.
      return json({
        id: question.id,
        stem: question.stem,
        difficulty: question.difficulty,
        alreadyAnswered: seen.has(question.id),
        options: question.options?.map((option) => ({ key: option.key, text: option.text })),
        hint: `To check the answer, call get_question with id ${question.id}.`,
      });
    },
  },
  {
    name: 'grade_frq',
    description: "Score a student's free-response answer against the question rubric, returning the points per criterion.",
    parameters: {
      type: 'object',
      properties: {
        questionId: { type: 'string' },
        studentAnswer: { type: 'string', description: "What the student wrote. Never pass your own wording as theirs." },
      },
      required: ['questionId', 'studentAnswer'],
      additionalProperties: false,
    },
    run: async (args) => {
      const questionId = typeof args.questionId === 'string' ? args.questionId : '';
      const studentAnswer = typeof args.studentAnswer === 'string' ? args.studentAnswer : '';
      if (!questionId) return json({ error: 'grade_frq needs a questionId' });
      if (studentAnswer.trim().length === 0) {
        return json({ error: 'grade_frq needs the text the student actually wrote' });
      }
      const [, courseSlug, topicId] = questionIdPattern.exec(questionId) ?? [];
      if (!courseSlug || !topicId) return json({ error: `${questionId} is not a bank question id` });
      const question = (await getQuestions(courseSlug, topicId)).find((item) => item.id === questionId);
      if (!question) return json({ error: `No question ${questionId}` });
      if (!question.rubric || question.rubric.length === 0) {
        return json({ error: 'That question has no rubric to score against.' });
      }
      return json({
        questionId,
        totalPoints: question.rubric.reduce((sum, criterion) => sum + criterion.points, 0),
        criteria: question.rubric,
        // Nothing is pre-scored. A rubric is a checklist for the tutor to reason
        // through out loud, not an answer key, and the awarded points come back in
        // the tutor's reply where the student can see the reasoning.
        instruction: 'Award each criterion in turn and show why, in the reply.',
      });
    },
  },
  {
    name: 'log_misconception',
    description: 'Record that the student is stuck on something in this topic, so it can be raised again later.',
    parameters: {
      type: 'object',
      properties: { note: { type: 'string', description: "The sticking point, in the student's own terms." } },
      required: ['note'],
      additionalProperties: false,
    },
    run: async (args, context) => {
      const note = typeof args.note === 'string' ? args.note.trim() : '';
      if (note.length === 0) return json({ error: 'note is required' });
      await logMisconception(
        { userId: context.userId, course: context.course, topicId: context.topicId, note },
        context.db,
      );
      return json({ saved: true });
    },
  },
  {
    name: 'list_units',
    description: 'List the units in the current course, with how many practice topics each one has.',
    parameters: noArguments,
    run: async (_args, context) => {
      const course = await getCourse(context.course);
      if (!course) return json({ error: `Unknown course ${context.course}` });
      const units = await Promise.all(course.units.map(async (unit) => ({
        number: unit.number,
        title: unit.title,
        topicCount: (await getTopics(course, unit.number)).length,
      })));
      return json({ course: course.title, units });
    },
  },
];

/** The schema handed to the model. Executors are functions and do not serialise. */
export function toolSchemas(): Array<{ name: string; description: string; parameters: unknown }> {
  return TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

export function findTool(name: string): ToolSpec | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** Turns `{course: x}` into `[COURSE]`, so a tool name cannot appear in its own arguments. */
export function parseToolArguments(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    // A malformed argument string is the model's mistake, not a crash. Returning empty
    // lets the tool apply its own defaults and report what it needed.
    return {};
  }
}