import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  ANTHROPIC_MESSAGES_URL,
  anthropicMessages,
  anthropicMessagesUrl,
  anthropicProvider,
  anthropicStructured,
} from '../src/lib/tutor/anthropic';
import {
  providerFor,
  resolveAnthropicConfig,
  resolveProvider,
  ProviderConfigurationError,
  type Event,
} from '../src/lib/tutor/provider';
import { runTutorLoop } from '../src/lib/tutor/loop';
import {
  GraderConfigurationError,
  gradeFrq,
  resolveGraderProvider,
} from '../src/lib/grading';

const sse = (...events: Array<Record<string, unknown>>) =>
  new Response(
    events
      .map(
        (event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
      )
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );

const request = {
  system: 'Be a tutor.',
  input: [{ role: 'user', content: 'Hi' }],
  tools: [
    {
      type: 'function' as const,
      name: 'next_question',
      description: 'Pick a question.',
      parameters: { type: 'object', properties: {} },
    },
  ],
};

function recorder(response: () => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (
    url: string | URL | Request,
    init?: RequestInit,
  ) => {
    calls.push({ url: String(url), init: init ?? {} });
    return response();
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe('anthropicMessages', () => {
  it('turns tool calls and outputs into tool_use and tool_result blocks', () => {
    expect(
      anthropicMessages([
        { role: 'user', content: 'Quiz me' },
        { role: 'assistant', content: 'Sure.' },
        {
          type: 'function_call',
          call_id: 'toolu_1',
          name: 'next_question',
          arguments: '{"a":1}',
        },
        {
          type: 'function_call',
          call_id: 'toolu_2',
          name: 'next_question',
          arguments: 'not json',
        },
        {
          type: 'function_call_output',
          call_id: 'toolu_1',
          output: '{"id":"q1"}',
        },
        {
          type: 'function_call_output',
          call_id: 'toolu_2',
          output: '{"id":"q2"}',
        },
      ]),
    ).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Quiz me' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Sure.' },
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'next_question',
            input: { a: 1 },
          },
          { type: 'tool_use', id: 'toolu_2', name: 'next_question', input: {} },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_1',
            content: '{"id":"q1"}',
          },
          {
            type: 'tool_result',
            tool_use_id: 'toolu_2',
            content: '{"id":"q2"}',
          },
        ],
      },
    ]);
  });
});

describe('anthropicProvider', () => {
  it('streams text and assembles a tool call from partial JSON', async () => {
    const { calls, fetchImpl } = recorder(() =>
      sse(
        { type: 'message_start', message: {} },
        {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'text', text: '' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'Let me ' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'pick one.' },
        },
        { type: 'content_block_stop', index: 0 },
        {
          type: 'content_block_start',
          index: 1,
          content_block: {
            type: 'tool_use',
            id: 'toolu_9',
            name: 'next_question',
            input: {},
          },
        },
        {
          type: 'content_block_delta',
          index: 1,
          delta: { type: 'input_json_delta', partial_json: '{"topic' },
        },
        {
          type: 'content_block_delta',
          index: 1,
          delta: { type: 'input_json_delta', partial_json: 'Id":"1.1"}' },
        },
        { type: 'content_block_stop', index: 1 },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
        { type: 'message_stop' },
      ),
    );
    const events: Event[] = [];
    const turn = await anthropicProvider(
      { apiKey: 'sk-test', model: 'claude-haiku-5-5', timeoutMs: 5000 },
      fetchImpl,
    ).stream(request, (event) => events.push(event));

    expect(turn).toMatchObject({
      text: 'Let me pick one.',
      finishReason: 'complete',
      toolCalls: [
        {
          id: 'toolu_9',
          name: 'next_question',
          arguments: '{"topicId":"1.1"}',
        },
      ],
    });
    expect(events.map((event) => event.type)).toEqual([
      'delta',
      'delta',
      'done',
    ]);
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({
      model: 'claude-haiku-5-5',
      stream: true,
      system: 'Be a tutor.',
      tools: [
        {
          name: 'next_question',
          input_schema: { type: 'object', properties: {} },
        },
      ],
    });
    expect(calls[0]!.init.headers).toMatchObject({ 'x-api-key': 'sk-test' });
  });

  it('maps max_tokens and refusal to cut_off and blocked', async () => {
    for (const [stop, expected] of [
      ['max_tokens', 'cut_off'],
      ['refusal', 'blocked'],
      ['end_turn', 'complete'],
    ] as const) {
      const { fetchImpl } = recorder(() =>
        sse({ type: 'message_delta', delta: { stop_reason: stop } }),
      );
      const turn = await anthropicProvider(
        { apiKey: 'k', model: 'claude-haiku-5-5', timeoutMs: 5000 },
        fetchImpl,
      ).stream(request, () => undefined);
      expect(turn.finishReason).toBe(expected);
    }
  });

  it('redacts failures and never echoes the key', async () => {
    const failing = (async () => {
      throw new Error('boom sk-secret-key');
    }) as typeof fetch;
    const events: Event[] = [];
    const error = await anthropicProvider(
      { apiKey: 'sk-secret-key', model: 'claude-haiku-5-5', timeoutMs: 5000 },
      failing,
    )
      .stream(request, (event) => events.push(event))
      .catch((failure: Error) => failure);
    expect((error as Error).message).toBe('The tutor could not reach Claude.');
    expect(JSON.stringify(events)).not.toContain('sk-secret-key');
    expect(String((error as Error).cause)).not.toContain('sk-secret-key');
  });

  it('reports a missing key and rejects unknown models', async () => {
    await expect(
      anthropicProvider({ model: 'claude-haiku-5-5', timeoutMs: 5000 }).stream(
        request,
        () => undefined,
      ),
    ).rejects.toThrow('Claude is not set up. See docs/tutor.md.');
    expect(() =>
      anthropicProvider({
        apiKey: 'k',
        model: 'claude-opus-5-5',
        timeoutMs: 5000,
      }),
    ).toThrow('Invalid AYC_ANTHROPIC_MODEL');
  });
});

describe('provider selection', () => {
  it('selects Claude from the environment and needs a key in production', () => {
    expect(
      resolveProvider({
        AYC_TUTOR_PROVIDER: 'anthropic',
        ANTHROPIC_API_KEY: ' sk-1 ',
      }),
    ).toEqual({
      kind: 'anthropic',
      apiKey: 'sk-1',
      model: 'claude-haiku-5-5',
      timeoutMs: 120_000,
    });
    expect(resolveProvider({ AYC_TUTOR_PROVIDER: 'anthropic' })).toEqual({
      kind: 'mock',
    });
    expect(() =>
      resolveProvider({
        AYC_TUTOR_PROVIDER: 'anthropic',
        NODE_ENV: 'production',
      }),
    ).toThrow(ProviderConfigurationError);
    expect(() => resolveProvider({ AYC_TUTOR_PROVIDER: 'nonsense' })).toThrow(
      'Use anthropic, gemini or chatgpt',
    );
    expect(
      providerFor(resolveAnthropicConfig({ ANTHROPIC_API_KEY: 'k' })).name,
    ).toBe('anthropic');
  });
});

describe('Claude FRQ grading', () => {
  const input = {
    course: 'psychology',
    stem: 'Explain.',
    rubric: [
      { points: 1, criterion: 'Names encoding' },
      { points: 2, criterion: 'Gives an example' },
    ],
    answer: 'Encoding is the first step. For example, a name.',
  };

  it('reads the forced tool call as the grade', async () => {
    const { calls, fetchImpl } = recorder(() =>
      Response.json({
        content: [
          {
            type: 'tool_use',
            name: 'record_grade',
            input: {
              criteria: [
                { awarded: 1, feedback: 'Names it.' },
                { awarded: 5, feedback: 'Example given.' },
              ],
              summary: 'Good.',
            },
          },
        ],
      }),
    );
    const grade = await gradeFrq(input, {
      env: { AYC_GRADER_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-1' },
      fetchImpl,
    });
    expect(grade).toMatchObject({
      total: 3,
      max: 3,
      model: 'claude-haiku-5-5',
    });
    expect(grade.criteria[1]!.awarded).toBe(2);
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.tool_choice).toEqual({ type: 'tool', name: 'record_grade' });
    // Haiku 5.5 answers 400 "`temperature` is deprecated for this model".
    expect(body).not.toHaveProperty('temperature');
    expect(body.messages[0].content).toContain('Names encoding');
    expect(body.messages[0].content).toContain('<student_answer>');
  });

  it('fails closed on a missing key, a bad reply or an upstream error', async () => {
    const env = { AYC_GRADER_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-1' };
    await expect(
      gradeFrq(input, { env: { AYC_GRADER_PROVIDER: 'anthropic' } }),
    ).rejects.toMatchObject({ name: 'Error', message: 'setup' });
    const empty = recorder(() =>
      Response.json({ content: [{ type: 'text', text: 'hi' }] }),
    );
    await expect(
      gradeFrq(input, { env, fetchImpl: empty.fetchImpl }),
    ).rejects.toThrow();
    const down = recorder(() => new Response('no', { status: 529 }));
    await expect(
      gradeFrq(input, { env, fetchImpl: down.fetchImpl }),
    ).rejects.toMatchObject({
      message: 'upstream',
    });
  });

  it('defaults the grader to Claude Haiku 5.5 and fails clearly without a key', async () => {
    expect(
      resolveGraderProvider({
        NODE_ENV: 'development',
        ANTHROPIC_API_KEY: 'k',
      }),
    ).toMatchObject({
      kind: 'anthropic',
      apiKey: 'k',
      model: 'claude-haiku-5-5',
    });
    expect(
      resolveGraderProvider({
        ANTHROPIC_API_KEY: 'k',
        AYC_ANTHROPIC_MODEL: 'claude-haiku-5-5',
        AYC_GRADER_MODEL: 'claude-haiku-5-5',
      }),
    ).toMatchObject({ kind: 'anthropic' });
    // Test and memory runs stay on the mock, even with a key exported; an
    // explicit provider still selects Claude.
    expect(resolveGraderProvider({ NODE_ENV: 'test' })).toEqual({
      kind: 'mock',
    });
    expect(resolveGraderProvider({ AYC_DATA_DIR: 'memory' })).toEqual({
      kind: 'mock',
    });
    expect(
      resolveGraderProvider({ AYC_DATA_DIR: 'memory', ANTHROPIC_API_KEY: 'k' }),
    ).toEqual({ kind: 'mock' });
    expect(
      resolveGraderProvider({ NODE_ENV: 'test', ANTHROPIC_API_KEY: 'k' }),
    ).toEqual({ kind: 'mock' });
    expect(
      resolveGraderProvider({
        AYC_DATA_DIR: 'memory',
        AYC_GRADER_PROVIDER: 'anthropic',
        ANTHROPIC_API_KEY: 'k',
      }),
    ).toMatchObject({ kind: 'anthropic' });
    // An unset provider with an old Vertex project no longer selects Gemini.
    expect(
      resolveGraderProvider({ NODE_ENV: 'test', AYC_GCP_PROJECT: 'p' }),
    ).toEqual({ kind: 'mock' });
    // Production without a key is a configuration error, never an invented grade.
    expect(() => resolveGraderProvider({ NODE_ENV: 'production' })).toThrow(
      GraderConfigurationError,
    );
    expect(() => resolveGraderProvider({ NODE_ENV: 'production' })).toThrow(
      /ANTHROPIC_API_KEY is missing/,
    );
    expect(() =>
      resolveGraderProvider({
        NODE_ENV: 'production',
        AYC_GRADER_PROVIDER: 'anthropic',
      }),
    ).toThrow(GraderConfigurationError);
    // Development without a key is the existing unavailable path, not a mock grade.
    await expect(
      gradeFrq(input, { env: { NODE_ENV: 'development' } }),
    ).rejects.toMatchObject({ message: 'setup' });
    await expect(
      gradeFrq(input, { env: { NODE_ENV: 'production' } }),
    ).rejects.toBeInstanceOf(GraderConfigurationError);
    // Gemini is archived but still selectable, including in memory mode.
    expect(
      resolveGraderProvider({
        AYC_GRADER_PROVIDER: 'gemini',
        AYC_DATA_DIR: 'memory',
        AYC_GCP_PROJECT: 'p',
      }),
    ).toMatchObject({ kind: 'gemini', project: 'p' });
  });

  it('only accepts known grader providers and models', () => {
    expect(
      resolveGraderProvider({
        AYC_GRADER_PROVIDER: 'anthropic',
        ANTHROPIC_API_KEY: 'k',
      }),
    ).toMatchObject({
      kind: 'anthropic',
      model: 'claude-haiku-5-5',
    });
    expect(() =>
      resolveGraderProvider({ AYC_GRADER_PROVIDER: 'other' }),
    ).toThrow('gemini, anthropic or mock');
  });

  it('anthropicStructured returns null when the tool is not called', async () => {
    const { fetchImpl } = recorder(() => Response.json({ content: [] }));
    await expect(
      anthropicStructured({
        apiKey: 'k',
        model: 'claude-haiku-5-5',
        system: 's',
        prompt: 'p',
        toolName: 't',
        inputSchema: { type: 'object' },
        timeoutMs: 1000,
        fetchImpl,
      }),
    ).resolves.toBeNull();
  });
});

describe('ANTHROPIC_BASE_URL', () => {
  it('defaults to the Claude API and accepts only it or a loopback stand-in', () => {
    expect(anthropicMessagesUrl()).toBe(ANTHROPIC_MESSAGES_URL);
    expect(anthropicMessagesUrl('  ')).toBe(ANTHROPIC_MESSAGES_URL);
    expect(anthropicMessagesUrl('https://api.anthropic.com/')).toBe(
      ANTHROPIC_MESSAGES_URL,
    );
    expect(anthropicMessagesUrl('http://127.0.0.1:8799')).toBe(
      'http://127.0.0.1:8799/v1/messages',
    );
    expect(anthropicMessagesUrl('http://localhost:8799/proxy/')).toBe(
      'http://localhost:8799/proxy/v1/messages',
    );
    for (const bad of [
      'http://api.anthropic.com',
      'https://evil.example.com',
      'https://127.0.0.1.example.com',
      'file:///etc/passwd',
      'not a url',
    ]) {
      expect(() => anthropicMessagesUrl(bad)).toThrow(/ANTHROPIC_BASE_URL/);
    }
  });

  it('routes tutor and grader calls to the configured loopback endpoint', async () => {
    const env = {
      AYC_TUTOR_PROVIDER: 'anthropic',
      AYC_GRADER_PROVIDER: 'anthropic',
      ANTHROPIC_API_KEY: 'sk-1',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:8799',
    };
    expect(resolveProvider(env)).toMatchObject({
      kind: 'anthropic',
      messagesUrl: 'http://127.0.0.1:8799/v1/messages',
    });
    expect(
      resolveAnthropicConfig({ ANTHROPIC_API_KEY: 'k' }),
    ).not.toHaveProperty('messagesUrl');
    const { calls, fetchImpl } = recorder(() =>
      Response.json({
        content: [
          {
            type: 'tool_use',
            name: 'record_grade',
            input: {
              criteria: [
                { index: 0, awarded: 1, feedback: 'Named.' },
                { index: 1, awarded: 0, feedback: 'No example.' },
              ],
              summary: 'Add an example.',
            },
          },
        ],
      }),
    );
    const grade = await gradeFrq(
      {
        course: 'psychology',
        stem: 'Explain encoding.',
        rubric: [
          { points: 1, criterion: 'Names encoding' },
          { points: 1, criterion: 'Gives an example' },
        ],
        answer: 'Encoding is the first step.',
      },
      { env, fetchImpl },
    );
    expect(grade).toMatchObject({
      total: 1,
      max: 2,
      model: 'claude-haiku-5-5',
    });
    expect(calls[0]?.url).toBe('http://127.0.0.1:8799/v1/messages');
  });
});

describe('Claude thinking blocks across tool rounds', () => {
  const thinking = {
    type: 'thinking',
    thinking: 'The student wants a definition; look it up first.',
    signature: 'sig-abc123',
  };
  // Behaves like the Messages API: a tool-use history must replay the assistant's
  // thinking block, unmodified and before the tool_use, or the request is a 400.
  function messagesApi() {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{
          role: string;
          content: Array<Record<string, unknown>>;
        }>;
      };
      bodies.push(body);
      const assistant = body.messages.find(
        (message) => message.role === 'assistant',
      );
      if (!assistant) {
        return sse(
          { type: 'message_start', message: { id: 'm1' } },
          {
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'thinking', thinking: '', signature: '' },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: {
              type: 'thinking_delta',
              thinking: 'The student wants a definition; ',
            },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'thinking_delta', thinking: 'look it up first.' },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'signature_delta', signature: 'sig-abc123' },
          },
          { type: 'content_block_stop', index: 0 },
          {
            type: 'content_block_start',
            index: 1,
            content_block: { type: 'text', text: '' },
          },
          {
            type: 'content_block_delta',
            index: 1,
            delta: { type: 'text_delta', text: 'Let me check. ' },
          },
          { type: 'content_block_stop', index: 1 },
          {
            type: 'content_block_start',
            index: 2,
            content_block: {
              type: 'tool_use',
              id: 'toolu_1',
              name: 'lookup_definition',
              input: {},
            },
          },
          {
            type: 'content_block_delta',
            index: 2,
            delta: {
              type: 'input_json_delta',
              partial_json: '{"term":"encoding"}',
            },
          },
          { type: 'content_block_stop', index: 2 },
          { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
        );
      }
      const [first, second, third] = assistant.content;
      if (
        JSON.stringify(first) !== JSON.stringify(thinking) ||
        JSON.stringify(second) !==
          JSON.stringify({ type: 'text', text: 'Let me check. ' }) ||
        third?.type !== 'tool_use'
      ) {
        return Response.json(
          {
            type: 'error',
            error: {
              type: 'invalid_request_error',
              message: 'thinking block missing',
            },
          },
          { status: 400 },
        );
      }
      return sse(
        {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'text', text: '' },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: 'Encoding stores information.' },
        },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
      );
    }) as typeof fetch;
    return { bodies, fetchImpl };
  }

  it('replays the signed thinking block before the tool_use in the next round', async () => {
    const api = messagesApi();
    const provider = anthropicProvider({
      apiKey: 'sk-1',
      model: 'claude-haiku-5-5',
      timeoutMs: 1000,
      fetchImpl: api.fetchImpl,
    });
    const result = await runTutorLoop({
      provider,
      system: 'Tutor.',
      history: [],
      message: 'What is encoding?',
      toolContext: { userId: 'u1', course: 'psychology', topicId: '1.1' },
    });
    expect(api.bodies).toHaveLength(2);
    expect(result.text).toContain('Encoding stores information.');
    expect(result.finishReason).toBe('complete');
  });

  it('is rejected by the API when the thinking block is dropped', async () => {
    const api = messagesApi();
    const messages = anthropicMessages([
      { role: 'user', content: 'What is encoding?' },
      {
        type: 'function_call',
        call_id: 'toolu_1',
        name: 'lookup_definition',
        arguments: '{}',
      },
      { type: 'function_call_output', call_id: 'toolu_1', output: '{}' },
    ]);
    const response = await api.fetchImpl(
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        body: JSON.stringify({ messages }),
      },
    );
    expect(response.status).toBe(400);
  });
});

describe('redirects from ANTHROPIC_BASE_URL', () => {
  it('never forwards the key or body to the redirect target', async () => {
    const seenByTarget: string[] = [];
    const target = createServer((req, res) => {
      seenByTarget.push(String(req.headers['x-api-key'] ?? 'no-key'));
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
    await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
    const targetPort = (target.address() as AddressInfo).port;
    const redirector = createServer((_req, res) => {
      res
        .writeHead(307, {
          location: `http://127.0.0.1:${targetPort}/v1/messages`,
        })
        .end();
    });
    await new Promise<void>((done) => redirector.listen(0, '127.0.0.1', done));
    const redirectPort = (redirector.address() as AddressInfo).port;
    try {
      const env = {
        AYC_GRADER_PROVIDER: 'anthropic',
        ANTHROPIC_API_KEY: 'sk-must-not-leak',
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${redirectPort}`,
      };
      await expect(
        gradeFrq(
          {
            course: 'psychology',
            stem: 'Explain encoding.',
            rubric: [{ points: 1, criterion: 'Names encoding' }],
            answer: 'Encoding is the first step.',
          },
          { env },
        ),
      ).rejects.toThrow();
      const provider = providerFor(
        resolveProvider({ ...env, AYC_TUTOR_PROVIDER: 'anthropic' }),
      );
      const events: Event[] = [];
      await expect(
        provider.stream(request, (event) => events.push(event)),
      ).rejects.toThrow('The tutor could not reach Claude.');
      expect(seenByTarget).toEqual([]);
    } finally {
      redirector.close();
      target.close();
    }
  });
});
