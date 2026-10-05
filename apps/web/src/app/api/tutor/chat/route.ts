import { getCourse, getTopic, getUnit } from '@ayc/content';
import {
  ensureUser,
  getUserThread,
  openThread,
  recordMessage,
  threadHistory,
  topicSummaries,
} from '@ayc/db';
import { isTutorMode, type TutorMode } from '@/lib/tutor/modes';
import { identity, isAuthorized } from '@/lib/auth';
import { describeContext, systemPrompt } from '@/lib/tutor/prompt';
import { providerFor, resolveProvider, type Event } from '@/lib/tutor/provider';
import { runTutorLoop } from '@/lib/tutor/loop';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const encoder = new TextEncoder();
const threadIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function frame(event: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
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

  await recordMessage({ threadId, role: 'user', content: message });

  let provider: ReturnType<typeof providerFor>;
  try {
    provider = providerFor(resolveProvider());
  } catch (failure) {
    const message =
      failure instanceof Error &&
      failure.message.startsWith('Invalid AYC_GEMINI_MODEL')
        ? failure.message
        : 'The tutor could not reach Gemini.';
    return Response.json({ error: message }, { status: 503 });
  }
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Event) => controller.enqueue(frame(event));
      try {
        const result = await runTutorLoop({
          provider,
          system,
          history: history.map((turn) => ({
            role: turn.role,
            content: turn.content,
          })),
          message,
          toolContext: { userId: user.id, course: courseSlug, topicId },
          onEvent: send,
        });
        await recordMessage({
          threadId,
          role: 'assistant',
          content: result.text,
          toolResults: result.toolCalls.map((call) => ({
            name: call.name,
            ok: call.ok,
          })),
        });
        controller.enqueue(
          frame({
            type: 'final',
            text: result.text,
            threadId,
            provider: provider.name,
          }),
        );
      } catch (failure) {
        // Providers redact upstream failures before they reach this route.
        const reason = (failure as Error).message;
        await recordMessage({
          threadId,
          role: 'assistant',
          content: `Tutor error: ${reason}`,
        });
        controller.enqueue(
          frame({
            type: 'final',
            text: `Sorry, that did not work: ${reason}`,
            threadId,
            provider: provider.name,
          }),
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      // no-transform matters: any proxy that re-encodes the body would buffer the
      // deltas and the tutor would stop feeling like it was typing.
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
      connection: 'keep-alive',
    },
  });
}

/**
 * Which provider is active, so the dock can say so before the first message. Reports
 * whether a secret is configured and never the secret itself, nor any part of it.
 */
export async function GET() {
  const choice = resolveProvider();
  return Response.json({
    provider: choice.kind,
    bridgeConfigured: choice.kind === 'siwc',
  });
}
