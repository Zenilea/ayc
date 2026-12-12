import { getCourse, getTopic, getUnit, unitOf } from '@ayc/content';
import {
  ensureUser,
  getUserThread,
  openThread,
  AI_BUDGET_LIMIT_MESSAGES,
  reserveAiBudget,
  refundAiBudget,
  recordMessage,
  threadHistory,
  touchThread,
  topicSummaries,
} from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import {
  tutorChatConfigResponseSchema,
  tutorChatRequestSchema,
} from '@/lib/api-schemas';
import { describeContext, systemPrompt } from '@/lib/tutor/prompt';
import {
  ProviderConfigurationError,
  providerFor,
  resolveProvider,
  type Event,
} from '@/lib/tutor/provider';
import { runTutorLoop } from '@/lib/tutor/loop';
import {
  nextPendingQuestionId,
  parseTutorToolOutput,
  pendingQuestionFrom,
  pendingQuestionNote,
  precheckPendingAnswer,
} from '@/lib/tutor/pending-question';
import type { ToolContext } from '@/lib/tutor/tools';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const encoder = new TextEncoder();
function frame(event: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

function providerError(failure: unknown) {
  const message = failure instanceof Error ? failure.message : '';
  if (
    failure instanceof ProviderConfigurationError ||
    message.startsWith('Invalid AYC_GEMINI_MODEL') ||
    message.startsWith('Invalid AYC_ANTHROPIC_MODEL')
  )
    return message;
  return 'The tutor could not reach its AI provider. Check the tutor configuration and try again.';
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  const body = await request.json().catch(() => null);
  if (
    typeof body === 'object' &&
    body !== null &&
    'message' in body &&
    typeof body.message === 'string' &&
    body.message.length > 4_000
  ) {
    return Response.json({ error: 'Message too long' }, { status: 413 });
  }
  const parsed = tutorChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid tutor chat request' },
      { status: 400 },
    );
  }
  const { course: courseSlug, topicId, message, mode } = parsed.data;
  const requestedThreadId = parsed.data.threadId;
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
  const pendingId = pendingQuestionFrom(history);
  const toolContext: ToolContext = {
    userId: user.id,
    course: courseSlug,
    topicId,
    latestUserMessage: message,
    pendingQuestionId: pendingId ?? undefined,
  };
  const { precheckedAnswer, note: checkedAnswerNote } =
    await precheckPendingAnswer({
      courseSlug,
      topicId,
      message,
      pendingId,
      toolContext,
    });
  const unitNumber = unitOf(topicId);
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
    pendingId && !precheckedAnswer ? pendingQuestionNote(pendingId) : null,
    checkedAnswerNote,
  ]
    .filter(Boolean)
    .join('\n\n');

  const reservedAt = new Date();
  if (!(await reserveAiBudget(user.id, 'tutor', 1, reservedAt))) {
    return Response.json(
      { error: AI_BUDGET_LIMIT_MESSAGES.tutor },
      { status: 429 },
    );
  }

  const abort = new AbortController();
  const abortRequest = () => abort.abort(request.signal.reason);
  if (request.signal.aborted) abortRequest();
  else request.signal.addEventListener('abort', abortRequest, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let replyProduced = false;
      const send = (event: Event) => {
        if (abort.signal.aborted || event.type === 'done') return;
        controller.enqueue(frame(event));
        if (event.type === 'delta' && event.text.length > 0) {
          replyProduced = true;
        }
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
        const nextPendingId = nextPendingQuestionId(
          result.toolCalls,
          pendingId,
          precheckedAnswer,
        );
        await recordMessage({
          threadId,
          role: 'assistant',
          content: result.text,
          toolResults: {
            calls: result.toolCalls.map((call) => {
              const output = parseTutorToolOutput(call.output);
              return {
                name: call.name,
                ok: call.ok,
                ...(call.name === 'next_question' ||
                call.name === 'get_question'
                  ? {
                      questionId:
                        output?.kind === 'question' ? output.questionId : null,
                    }
                  : {}),
              };
            }),
            pendingQuestionId: nextPendingId,
          },
        });
        replyProduced = true;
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
        if (!replyProduced) {
          await refundAiBudget(user.id, 'tutor', reservedAt);
        }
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
    let defaultKind: string | null = null;
    try {
      defaultKind = resolveProvider({
        ...process.env,
        AYC_TUTOR_PROVIDER: undefined,
      }).kind;
    } catch {
      // An unconfigured default (for example no Claude key) is not the active provider.
    }
    // A development run that fell back to the mock (no Claude key) says so;
    // test and in-memory runs use the mock on purpose and stay quiet.
    const intendedMock =
      process.env.NODE_ENV === 'test' || process.env.AYC_DATA_DIR === 'memory';
    const providerInfo =
      choice.kind === defaultKind && (choice.kind !== 'mock' || intendedMock)
        ? null
        : choice.kind === 'siwc'
          ? 'Running on your ChatGPT plan'
          : choice.kind === 'gemini'
            ? 'Running on Gemini through your Google Cloud project'
            : choice.kind === 'anthropic'
              ? `Running on ${choice.model === 'claude-haiku-5-5' ? 'Claude Haiku 5.5' : choice.model} through the Claude API`
              : 'Mock provider, deterministic replies';
    return Response.json(
      tutorChatConfigResponseSchema.parse({
        provider: choice.kind,
        bridgeConfigured: choice.kind === 'siwc',
        providerInfo,
      }),
    );
  } catch (failure) {
    return Response.json({ error: providerError(failure) }, { status: 503 });
  }
}
