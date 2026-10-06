import { getCourse, getQuestions, getTopic, getUnit } from '@ayc/content';
import {
  ensureUser,
  getUserThread,
  openThread,
  recordMessage,
  threadHistory,
  touchThread,
  topicSummaries,
} from '@ayc/db';
import { isTutorMode, type TutorMode } from '@/lib/tutor/modes';
import { identity, isAuthorized } from '@/lib/auth';
import { describeContext, systemPrompt } from '@/lib/tutor/prompt';
import {
  ProviderConfigurationError,
  providerFor,
  resolveProvider,
  type Event,
} from '@/lib/tutor/provider';
import { runTutorLoop } from '@/lib/tutor/loop';
import { findTool, statedOptionKey } from '@/lib/tutor/tools';
import type { ToolContext } from '@/lib/tutor/tools';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const encoder = new TextEncoder();
const threadIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function frame(event: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

function providerError(failure: unknown) {
  const message = failure instanceof Error ? failure.message : '';
  if (
    failure instanceof ProviderConfigurationError ||
    message.startsWith('Invalid AYC_GEMINI_MODEL')
  )
    return message;
  return 'The tutor could not reach its AI provider. Check the tutor configuration and try again.';
}

function pendingQuestionId(toolResults: unknown): string | null {
  if (!toolResults || typeof toolResults !== 'object') return null;
  const metadata = toolResults as { pendingQuestionId?: unknown };
  return typeof metadata.pendingQuestionId === 'string'
    ? metadata.pendingQuestionId
    : null;
}

function questionIdFromOutput(output: string): string | null {
  try {
    const parsed = JSON.parse(output) as { id?: unknown };
    return typeof parsed.id === 'string' ? parsed.id : null;
  } catch {
    return null;
  }
}

function resultQuestionId(output: string): string | null {
  try {
    const parsed = JSON.parse(output) as { questionId?: unknown };
    return typeof parsed.questionId === 'string' ? parsed.questionId : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    course?: unknown;
    topicId?: unknown;
    mode?: unknown;
    message?: unknown;
    threadId?: unknown;
  } | null;
  const courseSlug = typeof body?.course === 'string' ? body.course : '';
  const topicId = typeof body?.topicId === 'string' ? body.topicId : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const mode: TutorMode = isTutorMode(body?.mode) ? body.mode : 'explain';
  if (!courseSlug || !/^\d+\.\d+$/.test(topicId) || message.length === 0) {
    return Response.json(
      { error: 'course, topicId and a message are required' },
      { status: 400 },
    );
  }
  const requestedThreadId =
    typeof body?.threadId === 'string' && body.threadId.length > 0
      ? body.threadId
      : undefined;
  if (requestedThreadId && !threadIdPattern.test(requestedThreadId)) {
    return Response.json({ error: 'Invalid threadId' }, { status: 400 });
  }
  if (message.length > 4_000)
    return Response.json({ error: 'Message too long' }, { status: 413 });
  const course = await getCourse(courseSlug);
  const topic = course ? await getTopic(course, topicId) : undefined;
  if (!course || !topic)
    return Response.json({ error: 'Unknown course or topic' }, { status: 404 });

  let provider: ReturnType<typeof providerFor>;
  try {
    provider = providerFor(resolveProvider());
  } catch (failure) {
    return Response.json({ error: providerError(failure) }, { status: 503 });
  }

  const user = await ensureUser(await identity(request));
  // Topics answered at least twice and scored below 70% are the ones worth naming.
  // A single unlucky answer should not be presented to the student as a weakness.
  const weak = (await topicSummaries(user.id, courseSlug))
    .filter(
      (summary) =>
        summary.answered >= 2 && summary.correct / summary.answered < 0.7,
    )
    .map((summary) => ({
      topicId: summary.topicId,
      correct: summary.correct,
      answered: summary.answered,
    }));

  let threadId: string;
  if (requestedThreadId) {
    const thread = await getUserThread(requestedThreadId, user.id);
    if (!thread || thread.course !== courseSlug || thread.topicId !== topicId) {
      return Response.json({ error: 'Thread not found' }, { status: 404 });
    }
    threadId = thread.id;
  } else {
    threadId = (
      await openThread(user.id, { course: courseSlug, topicId, mode })
    ).id;
  }
  const history = await threadHistory(threadId, 12);
  const latestAssistant = [...history]
    .reverse()
    .find((turn) => turn.role === 'assistant');
  const pendingId = pendingQuestionId(latestAssistant?.toolResults);
  const toolContext: ToolContext = {
    userId: user.id,
    course: courseSlug,
    topicId,
    latestUserMessage: message,
    pendingQuestionId: pendingId ?? undefined,
  };
  let precheckedAnswer:
    { questionId: string; answer: string; output: string } | undefined;
  let checkedAnswerNote: string | null = null;
  if (pendingId) {
    const pendingQuestion = (await getQuestions(courseSlug, topicId)).find(
      (question) => question.id === pendingId && question.kind === 'mcq',
    );
    const statedOptions = pendingQuestion?.options?.filter(({ key }) =>
      statedOptionKey(message, key),
    );
    if (pendingQuestion && statedOptions?.length === 1) {
      const answer = statedOptions[0]!.key;
      const output = await findTool('check_answer')!.run(
        { questionId: pendingId, answer },
        toolContext,
      );
      const result = JSON.parse(output) as {
        error?: unknown;
        questionId?: unknown;
        correct?: unknown;
        answer?: unknown;
        rationale?: unknown;
      };
      if (!result.error && result.questionId === pendingId) {
        precheckedAnswer = { questionId: pendingId, answer, output };
        checkedAnswerNote = [
          `Server-checked practice answer for question ${pendingId}.`,
          `The student chose ${answer}; the answer key is ${String(result.answer)}.`,
          `Correct: ${result.correct === true ? 'yes' : 'no'}.`,
          `Rationale: ${String(result.rationale ?? 'No rationale is available.')}`,
          'Base your feedback on this result.',
        ].join(' ');
      }
    }
  }
  const unitNumber = Number(topicId.split('.')[0]);
  const system = systemPrompt({
    mode,
    context: describeContext({
      courseTitle: course.title,
      unitNumber,
      unitTitle:
        (await getUnit(course, unitNumber))?.title ?? `Unit ${unitNumber}`,
      topicId: topic.id,
      topicTitle: topic.title,
      objectives: topic.objectives,
      keyIdeas: topic.keyIdeas,
      videos: topic.videos,
      weakTopics: weak,
    }),
  });
  const tutorSystem = [
    system,
    pendingId && !precheckedAnswer
      ? `Pending practice question id: ${pendingId}. Keep this question open and do not fetch another. If the student has not clearly selected an option, ask.`
      : null,
    checkedAnswerNote,
  ]
    .filter(Boolean)
    .join('\n\n');

  const abort = new AbortController();
  const abortRequest = () => abort.abort(request.signal.reason);
  if (request.signal.aborted) abortRequest();
  else request.signal.addEventListener('abort', abortRequest, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Event) => {
        if (abort.signal.aborted || event.type === 'done') return;
        controller.enqueue(frame(event));
      };
      try {
        const result = await runTutorLoop({
          provider,
          system: tutorSystem,
          history: history.map((turn) => ({
            role: turn.role,
            content: turn.content,
          })),
          message,
          toolContext: {
            ...toolContext,
            pendingQuestionId: precheckedAnswer
              ? undefined
              : (pendingId ?? undefined),
            precheckedAnswer,
          },
          onEvent: send,
          signal: abort.signal,
        });
        abort.signal.throwIfAborted();
        // Save a user turn only when its provider work has completed successfully.
        await recordMessage({ threadId, role: 'user', content: message });
        const newPendingId = result.toolCalls
          .filter(
            (call) =>
              (call.name === 'next_question' || call.name === 'get_question') &&
              call.ok,
          )
          .map((call) => questionIdFromOutput(call.output))
          .find((questionId): questionId is string => questionId !== null);
        const answerWasChecked =
          Boolean(precheckedAnswer) ||
          result.toolCalls.some(
            (call) =>
              call.name === 'check_answer' &&
              call.ok &&
              resultQuestionId(call.output) === pendingId,
          );
        const nextPendingId =
          newPendingId ?? (answerWasChecked ? null : pendingId);
        await recordMessage({
          threadId,
          role: 'assistant',
          content: result.text,
          toolResults: {
            calls: result.toolCalls.map((call) => ({
              name: call.name,
              ok: call.ok,
              ...(call.name === 'next_question' || call.name === 'get_question'
                ? { questionId: questionIdFromOutput(call.output) }
                : {}),
            })),
            pendingQuestionId: nextPendingId,
          },
        });
        await touchThread(threadId);
        const status =
          result.finishReason === 'cut_off'
            ? 'cut_off'
            : result.finishReason === 'blocked'
              ? 'blocked'
              : result.finishReason === 'round_limit'
                ? 'round_limit'
                : result.text.trim().length === 0
                  ? 'empty'
                  : 'complete';
        controller.enqueue(
          frame({
            type: 'final',
            text: result.text,
            threadId,
            provider: provider.name,
            status,
          }),
        );
      } catch (failure) {
        if (abort.signal.aborted) return;
        // Providers redact upstream failures before they reach this route.
        const message =
          failure instanceof Error
            ? failure.message
            : 'The tutor could not answer.';
        controller.enqueue(
          frame({
            type: 'final',
            text: `Sorry, that did not work: ${message}`,
            threadId,
            provider: provider.name,
            status: 'error',
          }),
        );
      } finally {
        request.signal.removeEventListener('abort', abortRequest);
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
      connection: 'keep-alive',
    },
  });
}

/** The browser receives only the selected provider name, never configuration values. */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  try {
    const choice = resolveProvider();
    return Response.json({
      provider: choice.kind,
      bridgeConfigured: choice.kind === 'siwc',
    });
  } catch (failure) {
    return Response.json({ error: providerError(failure) }, { status: 503 });
  }
}
