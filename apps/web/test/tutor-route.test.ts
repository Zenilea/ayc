import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { GET, POST } from '../src/app/api/tutor/chat/route';
import { tutorChatConfigResponseSchema } from '../src/lib/api-schemas';
import { ensureUser, getDb, openThread, schema, threadHistory } from '@ayc/db';
import * as tutorProvider from '../src/lib/tutor/provider';
import { ProviderConfigurationError } from '../src/lib/tutor/provider';
import type {
  Event,
  ProviderRequest,
  TutorProvider,
} from '../src/lib/tutor/provider';

const routeUser = 'tutor-route@e2e.test';
const foreignUser = 'tutor-route-foreign@e2e.test';

function post(body: unknown) {
  return new NextRequest('http://127.0.0.1:8795/api/tutor/chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-ayc-dev-user': routeUser,
    },
    body: JSON.stringify(body),
  });
}

/** Reads the SSE body to completion and returns the decoded events. */
async function readEvents(
  response: Response,
): Promise<Array<Record<string, unknown>>> {
  const text = await response.text();
  return text
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>);
}

const valid = {
  course: 'psychology',
  topicId: '1.1',
  mode: 'explain',
  message: 'Explain the somatic system.',
};

afterEach(async () => {
  vi.restoreAllMocks();
  const db = await getDb();
  const users = (await db.select().from(schema.users)).filter((user) =>
    [routeUser, foreignUser].includes(user.email),
  );
  const userIds = users.map((user) => `'${user.id}'`).join(', ');
  if (userIds.length === 0) return;
  for (const table of [
    'frq_grades',
    'attempts',
    'topic_progress',
    'review_cards',
    'misconceptions',
    'tutor_threads',
  ]) {
    await db.execute(`delete from ${table} where user_id in (${userIds})`);
  }
  await db.execute(`delete from users where id in (${userIds})`);
});

describe('POST /api/tutor/chat', () => {
  async function runProviderFailure(
    failure: Error,
    streamReply = false,
  ): Promise<number | undefined> {
    const provider: TutorProvider = {
      name: 'mock',
      stream: async (_request, onEvent) => {
        if (streamReply) onEvent({ type: 'delta', text: 'A partial reply.' });
        throw failure;
      },
    };
    vi.spyOn(tutorProvider, 'providerFor').mockReturnValue(provider);
    const response = await POST(post(valid));
    expect(response.status).toBe(200);
    await readEvents(response);

    const user = await ensureUser(routeUser);
    const [budget] = await (
      await getDb()
    )
      .select()
      .from(schema.aiUsageBudgets)
      .where(eq(schema.aiUsageBudgets.userId, user.id));
    return budget?.used;
  }

  it('refunds the tutor budget when the engine fails before replying', async () => {
    expect(await runProviderFailure(new Error('engine failed'))).toBe(0);
  });

  it('refunds the tutor budget when the upstream request times out', async () => {
    const timeout = new Error('upstream timed out');
    timeout.name = 'TimeoutError';
    expect(await runProviderFailure(timeout)).toBe(0);
  });

  it('refunds the tutor budget when provider configuration fails upstream', async () => {
    expect(
      await runProviderFailure(
        new ProviderConfigurationError('Provider is not configured.'),
      ),
    ).toBe(0);
  });

  it('keeps the tutor budget reserved after reply text has streamed', async () => {
    expect(await runProviderFailure(new Error('engine failed'), true)).toBe(1);
  });

  it('rejects malformed request bodies before opening a thread', async () => {
    const rejectedBodies: Array<[unknown, number]> = [
      [{ ...valid, message: '  ' }, 400],
      [{ ...valid, mode: 'unknown' }, 400],
      [{ ...valid, threadId: 'not-a-uuid' }, 400],
      [{ ...valid, unexpected: true }, 400],
      [{ ...valid, message: 'x'.repeat(4_001) }, 413],
    ];
    for (const [body, status] of rejectedBodies) {
      const response = await POST(post(body));
      expect(response.status).toBe(status);
      if (status === 400)
        expect(await response.json()).toEqual({
          error: 'Invalid tutor chat request',
        });
    }
    const user = await getDb().then((db) =>
      db
        .select()
        .from(schema.users)
        .then((users) => users.find((item) => item.email === routeUser)),
    );
    expect(user).toBeUndefined();
  });

  it('remembers the quiz question and checks a clear answer before model generation', async () => {
    const requests: ProviderRequest[] = [];
    let questionId = '';
    let storedCheck = '';
    const provider: TutorProvider = {
      name: 'mock',
      stream: async (request, _onEvent: (event: Event) => void) => {
        requests.push(request);
        if (requests.length === 1) {
          return {
            text: '',
            toolCalls: [
              { id: 'next-question', name: 'next_question', arguments: '{}' },
            ],
          };
        }
        if (requests.length === 2) {
          const output = request.input.find(
            (item) => item.type === 'function_call_output',
          )?.output;
          questionId = (JSON.parse(String(output)) as { id: string }).id;
          return {
            text: 'Here is your practice question with its options.',
            toolCalls: [],
          };
        }
        if (requests.length === 3) {
          return {
            text: '',
            toolCalls: [
              {
                id: 'duplicate-check',
                name: 'check_answer',
                arguments: JSON.stringify({ questionId, answer: 'B' }),
              },
            ],
          };
        }
        storedCheck = String(
          request.input.find((item) => item.type === 'function_call_output')
            ?.output,
        );
        return {
          text: 'I checked your answer against the key.',
          toolCalls: [],
        };
      },
    };
    vi.spyOn(tutorProvider, 'providerFor').mockReturnValue(provider);

    const firstEvents = await readEvents(
      await POST(
        post({
          course: 'biology',
          topicId: '1.1',
          mode: 'quiz',
          message:
            'Quiz me with one of my own practice questions for this topic. Show the options.',
        }),
      ),
    );
    const threadId = (
      firstEvents.find((event) => event.type === 'final') as {
        threadId: string;
      }
    ).threadId;
    expect(firstEvents.filter((event) => event.type === 'tool')).toEqual([
      { type: 'tool', name: 'next_question' },
    ]);
    expect(questionId).toMatch(/^biology-1\.1-q\d+$/);

    const secondEvents = await readEvents(
      await POST(
        post({
          course: 'biology',
          topicId: '1.1',
          mode: 'quiz',
          message: 'My answer is B.',
          threadId,
        }),
      ),
    );
    expect(secondEvents.find((event) => event.type === 'final')).toMatchObject({
      text: 'I checked your answer against the key.',
      threadId,
    });
    expect(requests[2]!.system).toContain(
      `Server-checked practice answer for question ${questionId}.`,
    );
    const checked = JSON.parse(storedCheck) as {
      questionId: string;
      answer: string;
      correct: boolean;
      rationale: string;
    };
    expect(checked).toMatchObject({ questionId, answer: expect.any(String) });
    expect(checked.rationale).toBeTruthy();
    expect(requests[2]!.system).toContain(`answer key is ${checked.answer}`);
    expect(requests[2]!.system).toContain(
      `Correct: ${checked.correct ? 'yes' : 'no'}.`,
    );

    const db = await getDb();
    const user = await ensureUser(routeUser);
    const attempts = (await db.select().from(schema.attempts)).filter(
      (attempt) => attempt.userId === user.id,
    );
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      questionId,
      source: 'tutor',
      answer: { value: 'B' },
    });
    const assistantTurns = (await threadHistory(threadId)).filter(
      (turn) => turn.role === 'assistant',
    );
    expect(assistantTurns[0]?.toolResults).toMatchObject({
      calls: [{ name: 'next_question', questionId }],
      pendingQuestionId: questionId,
    });
    expect(assistantTurns[1]?.toolResults).toMatchObject({
      pendingQuestionId: null,
    });
  });

  it('keeps a question pending and records no attempt for an unclear answer', async () => {
    let requestCount = 0;
    let questionId = '';
    const provider: TutorProvider = {
      name: 'mock',
      stream: async (request) => {
        requestCount += 1;
        if (requestCount === 1) {
          return {
            text: '',
            toolCalls: [
              { id: 'next-question', name: 'next_question', arguments: '{}' },
            ],
          };
        }
        if (requestCount === 2) {
          const output = request.input.find(
            (item) => item.type === 'function_call_output',
          )?.output;
          questionId = (JSON.parse(String(output)) as { id: string }).id;
          return { text: 'Choose an option.', toolCalls: [] };
        }
        expect(request.system).toContain(
          `Pending practice question id: ${questionId}.`,
        );
        if (requestCount === 3) {
          return {
            text: '',
            toolCalls: [
              {
                id: 'duplicate-next-question',
                name: 'next_question',
                arguments: '{}',
              },
            ],
          };
        }
        return {
          text: 'Take your time. Which option do you think?',
          toolCalls: [],
        };
      },
    };
    vi.spyOn(tutorProvider, 'providerFor').mockReturnValue(provider);

    const firstEvents = await readEvents(
      await POST(
        post({
          course: 'biology',
          topicId: '1.1',
          mode: 'quiz',
          message: 'Quiz me.',
        }),
      ),
    );
    const threadId = (
      firstEvents.find((event) => event.type === 'final') as {
        threadId: string;
      }
    ).threadId;
    const secondEvents = await readEvents(
      await POST(
        post({
          course: 'biology',
          topicId: '1.1',
          mode: 'quiz',
          message: 'not sure',
          threadId,
        }),
      ),
    );
    expect(secondEvents.find((event) => event.type === 'final')).toMatchObject({
      text: 'Take your time. Which option do you think?',
      threadId,
    });
    expect(requestCount).toBe(4);

    const db = await getDb();
    const user = await ensureUser(routeUser);
    expect(
      (await db.select().from(schema.attempts)).filter(
        (attempt) => attempt.userId === user.id,
      ),
    ).toHaveLength(0);
    const assistantTurns = (await threadHistory(threadId)).filter(
      (turn) => turn.role === 'assistant',
    );
    expect(assistantTurns[1]?.toolResults).toMatchObject({
      pendingQuestionId: questionId,
    });
  });

  it('streams a reply and records the conversation', async () => {
    const response = await POST(post(valid));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const events = await readEvents(response);
    const final = events.find((event) => event.type === 'final') as {
      text: string;
      threadId: string;
    };
    expect(final.text.length).toBeGreaterThan(0);
    expect(final.threadId).toBeTruthy();
    // The mock proves the tool loop ran, not just that a string came back.
    expect(events.some((event) => event.type === 'tool')).toBe(true);
    expect(events.some((event) => event.type === 'done')).toBe(false);
    expect(JSON.stringify(events)).not.toContain('"arguments"');

    const db = await getDb();
    const messages = (await db.select().from(schema.tutorMessages)).filter(
      (message) => message.threadId === final.threadId,
    );
    expect(messages.filter((message) => message.role === 'user')).toHaveLength(
      1,
    );
    expect(
      messages.filter((message) => message.role === 'assistant'),
    ).toHaveLength(1);
  });

  it('keeps the thread when one is supplied, so the conversation continues', async () => {
    const first = await readEvents(await POST(post(valid)));
    const threadId = (
      first.find((event) => event.type === 'final') as { threadId: string }
    ).threadId;
    const second = await readEvents(
      await POST(
        post({ ...valid, message: 'And a second question.', threadId }),
      ),
    );
    expect(
      (second.find((event) => event.type === 'final') as { threadId: string })
        .threadId,
    ).toBe(threadId);

    const db = await getDb();
    const user = await ensureUser(routeUser);
    const threads = (await db.select().from(schema.tutorThreads)).filter(
      (thread) => thread.userId === user.id,
    );
    expect(threads).toHaveLength(1);
    const messages = (await db.select().from(schema.tutorMessages)).filter(
      (message) => message.threadId === threadId,
    );
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(2);
  });

  it('opens a new thread when threadId is null or empty', async () => {
    for (const threadId of [null, '']) {
      const response = await POST(post({ ...valid, threadId }));
      expect(response.status).toBe(200);
      const events = await readEvents(response);
      expect(
        (events.find((event) => event.type === 'final') as { threadId: string })
          .threadId,
      ).toBeTruthy();
    }
    const db = await getDb();
    const user = await ensureUser(routeUser);
    expect(
      (await db.select().from(schema.tutorThreads)).filter(
        (thread) => thread.userId === user.id,
      ),
    ).toHaveLength(2);
  });

  it('accepts every mode and rejects nothing that is a real mode', async () => {
    for (const mode of [
      'explain',
      'quiz',
      'walkthrough',
      'check_frq',
      'teach_back',
    ]) {
      const response = await POST(post({ ...valid, mode }));
      expect(response.status, mode).toBe(200);
      await response.text();
    }
  });

  it('rejects unknown modes before opening a thread', async () => {
    const response = await POST(post({ ...valid, mode: 'do-something-else' }));
    expect(response.status).toBe(400);
    const db = await getDb();
    expect(
      (await db.select().from(schema.users)).some(
        (row) => row.email === routeUser,
      ),
    ).toBe(false);
  });

  it('rejects a malformed request without opening a stream', async () => {
    for (const body of [
      { ...valid, course: '' },
      { ...valid, topicId: 'nope' },
      { ...valid, message: '   ' },
      { topicId: '1.1', message: 'hi' },
    ]) {
      expect((await POST(post(body))).status, JSON.stringify(body)).toBe(400);
    }
  });

  it('refuses an unknown course or topic', async () => {
    expect(
      (await POST(post({ ...valid, course: 'not-a-course' }))).status,
    ).toBe(404);
    expect((await POST(post({ ...valid, topicId: '9.9' }))).status).toBe(404);
  });

  it('rejects malformed thread ids with 400 and inaccessible context with 404', async () => {
    expect(
      (await POST(post({ ...valid, threadId: 'not-a-uuid' }))).status,
    ).toBe(400);
    const owner = await ensureUser(routeUser);
    const ownThread = await openThread(owner.id, {
      course: 'biology',
      topicId: '1.1',
      mode: 'explain',
    });
    expect(
      (await POST(post({ ...valid, threadId: ownThread.id }))).status,
    ).toBe(404);
    const otherTopicThread = await openThread(owner.id, {
      course: 'psychology',
      topicId: '1.2',
      mode: 'explain',
    });
    expect(
      (await POST(post({ ...valid, threadId: otherTopicThread.id }))).status,
    ).toBe(404);
    const other = await ensureUser(foreignUser);
    const foreignThread = await openThread(other.id, {
      course: 'psychology',
      topicId: '1.1',
      mode: 'explain',
    });
    expect(
      (await POST(post({ ...valid, threadId: foreignThread.id }))).status,
    ).toBe(404);
  });

  it('refuses an over-long message', async () => {
    expect(
      (await POST(post({ ...valid, message: 'x'.repeat(4001) }))).status,
    ).toBe(413);
  });

  it('never echoes anything token-shaped', async () => {
    const raw = await (await POST(post(valid))).text();
    expect(raw).not.toMatch(
      /accessToken|refreshToken|Bearer |eyJ[A-Za-z0-9_-]{10,}/,
    );
  });

  it('refuses a caller that is not the owner under tailscale auth', async () => {
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    try {
      expect((await POST(post(valid))).status).toBe(403);
    } finally {
      delete process.env.AUTH_MODE;
      delete process.env.AYC_OWNER_EMAIL;
    }
  });
});

describe('GET /api/tutor/chat', () => {
  it('reports the provider without revealing any secret', async () => {
    const body = tutorChatConfigResponseSchema.parse(
      await (await GET(post({}))).json(),
    );
    expect(body.provider).toBe('mock');
    expect(body.providerInfo).toBeNull();
    expect(JSON.stringify(body)).not.toMatch(/secret|token/i);
  });

  it('names the mock when a development run falls back to it for lack of a Claude key', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('AYC_DATA_DIR', '/tmp/ayc-dev-data');
    vi.stubEnv('AYC_TUTOR_PROVIDER', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    try {
      const body = tutorChatConfigResponseSchema.parse(
        await (await GET(post({}))).json(),
      );
      expect(body).toMatchObject({
        provider: 'mock',
        providerInfo: 'Mock provider, deterministic replies',
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('names Claude Haiku 5.5 when the tutor runs on it', async () => {
    vi.stubEnv('AYC_TUTOR_PROVIDER', ' anthropic ');
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-test-not-a-real-key');
    try {
      const raw = await (await GET(post({}))).text();
      expect(JSON.parse(raw)).toMatchObject({
        provider: 'anthropic',
        providerInfo: 'Running on Claude Haiku 5.5 through the Claude API',
      });
      expect(raw).not.toContain('sk-test-not-a-real-key');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('says the bridge is configured without naming it when siwc is selected', async () => {
    process.env.AYC_TUTOR_PROVIDER = 'siwc';
    process.env.AYC_TUTOR_SECRET = 'super-secret-value';
    try {
      const raw = await (await GET(post({}))).text();
      expect(JSON.parse(raw)).toEqual({
        provider: 'siwc',
        bridgeConfigured: true,
        providerInfo: 'Running on your ChatGPT plan',
      });
      expect(raw).not.toContain('super-secret-value');
    } finally {
      delete process.env.AYC_TUTOR_PROVIDER;
      delete process.env.AYC_TUTOR_SECRET;
    }
  });

  it('returns a visible production configuration error for a missing ChatGPT secret', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('AUTH_MODE', 'tailscale');
    vi.stubEnv('AYC_OWNER_EMAIL', 'owner@local');
    process.env.AYC_TUTOR_PROVIDER = 'chatgpt';
    delete process.env.AYC_TUTOR_SECRET;
    try {
      const request = new NextRequest('http://127.0.0.1:8795/api/tutor/chat', {
        headers: { 'Tailscale-User-Login': 'owner@local' },
      });
      const response = await GET(request);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({
        error: expect.stringContaining('AYC_TUTOR_SECRET'),
      });
    } finally {
      vi.unstubAllEnvs();
      delete process.env.AYC_TUTOR_PROVIDER;
    }
  });
});
