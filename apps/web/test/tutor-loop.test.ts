import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mockProvider,
  parseSseChunk,
  ProviderConfigurationError,
  providerFor,
  resolveProvider,
  siwcProvider,
  type Event,
} from '../src/lib/tutor/provider';
import { MAX_TOOL_ROUNDS, runTutorLoop } from '../src/lib/tutor/loop';
import type { ProviderRequest } from '../src/lib/tutor/provider';

const context = {
  userId: '00000000-0000-0000-0000-000000000001',
  course: 'psychology',
  topicId: '1.1',
};

describe('SSE parsing', () => {
  it('reads text deltas, tool calls, completion and errors', () => {
    const chunk = [
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Hi "}\n\n',
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"there"}\n\n',
      'event: response.output_item.done\n' +
        'data: {"type":"response.output_item.done","item":{"type":"function_call",' +
        '"call_id":"c1","name":"get_topic","arguments":"{\\"a\\":1}"}}\n\n',
      'event: response.completed\ndata: {"type":"response.completed"}\n\n',
    ].join('');
    const parsed = parseSseChunk(chunk);
    expect(parsed.filter((p) => p.kind === 'delta')).toEqual([
      { kind: 'delta', text: 'Hi ' },
      { kind: 'delta', text: 'there' },
    ]);
    expect(parsed.find((p) => p.kind === 'tool')).toEqual({
      kind: 'tool',
      call: { id: 'c1', name: 'get_topic', arguments: '{"a":1}' },
    });
    expect(parsed.some((p) => p.kind === 'completed')).toBe(true);
  });

  it('reports a chunk that is not JSON rather than dropping it', () => {
    const parsed = parseSseChunk(
      'event: response.output_text.delta\ndata: {not json}\n\n',
    );
    expect(parsed).toEqual([
      { kind: 'error', message: 'Bridge sent a chunk that was not JSON.' },
    ]);
  });

  it('ignores keep-alive and non-JSON sentinels instead of erroring', () => {
    expect(parseSseChunk('data: [DONE]\n\n')).toEqual([]);
    expect(parseSseChunk(': ping\n\n')).toEqual([]);
  });

  it('surfaces a provider error message', () => {
    expect(
      parseSseChunk(
        'event: error\ndata: {"type":"error","message":"Not signed in."}\n\n',
      ),
    ).toEqual([{ kind: 'error', message: 'Not signed in.' }]);
  });
});

describe('provider selection', () => {
  it('keeps test and in-memory runs on mock and defaults other runs to Claude Haiku 5.5', () => {
    expect(resolveProvider({ NODE_ENV: 'test' })).toEqual({ kind: 'mock' });
    expect(resolveProvider({ AYC_DATA_DIR: 'memory' })).toEqual({
      kind: 'mock',
    });
    expect(
      resolveProvider({ NODE_ENV: 'development', ANTHROPIC_API_KEY: 'k' }),
    ).toMatchObject({ kind: 'anthropic', model: 'claude-haiku-5-5' });
    expect(
      resolveProvider({ NODE_ENV: 'production', ANTHROPIC_API_KEY: 'k' }),
    ).toMatchObject({
      kind: 'anthropic',
      apiKey: 'k',
      model: 'claude-haiku-5-5',
    });
    expect(
      resolveProvider({
        ANTHROPIC_API_KEY: 'k',
        AYC_ANTHROPIC_MODEL: 'claude-haiku-5-5',
      }),
    ).toMatchObject({ kind: 'anthropic' });
    // Development without a key still works on the mock.
    expect(resolveProvider({ NODE_ENV: 'development' })).toEqual({
      kind: 'mock',
    });
    // Production never falls back silently: a missing key or the mock is an error.
    expect(() => resolveProvider({ NODE_ENV: 'production' })).toThrow(
      ProviderConfigurationError,
    );
    expect(() => resolveProvider({ NODE_ENV: 'production' })).toThrow(
      /ANTHROPIC_API_KEY is missing/,
    );
    expect(() =>
      resolveProvider({ NODE_ENV: 'production', AYC_DATA_DIR: 'memory' }),
    ).toThrow(/AYC_TUTOR_PROVIDER=mock/);
  });

  it('keeps the archived Gemini provider selectable', () => {
    expect(resolveProvider({ AYC_TUTOR_PROVIDER: 'gemini' })).toMatchObject({
      kind: 'gemini',
      model: 'gemini-3.8-flash',
      location: 'global',
    });
    expect(
      resolveProvider({ NODE_ENV: 'production', AYC_TUTOR_PROVIDER: 'gemini' }),
    ).toMatchObject({ kind: 'gemini' });
    expect(
      resolveProvider({
        NODE_ENV: 'test',
        AYC_TUTOR_PROVIDER: 'gemini',
        ANTHROPIC_API_KEY: 'k',
      }),
    ).toMatchObject({ kind: 'gemini' });
  });

  it('only uses the bridge when both a provider and a secret are configured', () => {
    expect(resolveProvider({ AYC_TUTOR_PROVIDER: 'siwc' })).toEqual({
      kind: 'mock',
    });
    expect(
      resolveProvider({ AYC_TUTOR_PROVIDER: 'siwc', AYC_TUTOR_SECRET: 's' }),
    ).toEqual({ kind: 'siwc', baseUrl: 'http://127.0.0.1:8791', secret: 's' });
    expect(
      resolveProvider({ AYC_TUTOR_PROVIDER: 'chatgpt', AYC_TUTOR_SECRET: 's' }),
    ).toEqual({ kind: 'siwc', baseUrl: 'http://127.0.0.1:8791', secret: 's' });
  });

  it('shows a production configuration error instead of silently switching to mock', () => {
    expect(() =>
      resolveProvider({
        NODE_ENV: 'production',
        AYC_TUTOR_PROVIDER: 'chatgpt',
      }),
    ).toThrow(/AYC_TUTOR_SECRET is missing/);
    expect(() =>
      resolveProvider({
        NODE_ENV: 'production',
        AYC_TUTOR_PROVIDER: 'mock',
      }),
    ).toThrow(/AYC_TUTOR_PROVIDER=mock/);
  });

  it('builds a provider of the chosen kind', () => {
    expect(providerFor({ kind: 'mock' }).name).toBe('mock');
    expect(
      providerFor({ kind: 'siwc', baseUrl: 'http://127.0.0.1:1', secret: 's' })
        .name,
    ).toBe('siwc');
  });

  it('rejects an unknown provider setting clearly', () => {
    expect(() => resolveProvider({ AYC_TUTOR_PROVIDER: 'other' })).toThrow(
      /Invalid AYC_TUTOR_PROVIDER\. Use anthropic, gemini or chatgpt/,
    );
  });
});

describe('the bridge provider', () => {
  it('sends the secret header and never a provider token', async () => {
    const seen: Array<{
      url: string;
      headers: Record<string, string>;
      body: string;
    }> = [];
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        seen.push({
          url: String(url),
          headers: init?.headers as Record<string, string>,
          body: String(init?.body),
        });
        return new Response(
          'event: response.completed\ndata: {"type":"response.completed"}\n\n',
          { status: 200 },
        );
      },
    ) as unknown as typeof fetch;

    const provider = siwcProvider({
      baseUrl: 'http://127.0.0.1:8791',
      secret: 'the-secret',
      fetchImpl,
    });
    await provider.stream({ system: 'sys', input: [], tools: [] }, () => {});

    expect(seen[0]!.url).toBe('http://127.0.0.1:8791/v1/responses');
    expect(seen[0]!.headers['x-ayc-bridge-secret']).toBe('the-secret');
    expect(seen[0]!.headers.authorization).toBeUndefined();
    expect(seen[0]!.body).not.toMatch(/Bearer /);
  });

  it('passes the bridge refusal through and throws', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response('Missing or wrong shared secret.', { status: 401 }),
    ) as unknown as typeof fetch;
    const provider = siwcProvider({
      baseUrl: 'http://127.0.0.1:8791',
      secret: 'wrong',
      fetchImpl,
    });
    const events: Event[] = [];
    await expect(
      provider.stream({ system: 's', input: [], tools: [] }, (e) =>
        events.push(e),
      ),
    ).rejects.toThrow(/shared secret/);
    expect(events[0]).toEqual({
      type: 'error',
      message: 'Missing or wrong shared secret.',
    });
  });

  it('reassembles deltas split across chunk boundaries', async () => {
    const body = [
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta",',
      '"delta":"Hello "}\n\n',
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta",',
      '"delta":"world"}\n\n',
      'event: response.completed\ndata: {"type":"response.completed"}\n\n',
    ].join('');
    const stream = new Response(body).body!;
    const fetchImpl = vi.fn(
      async () => new Response(stream, { status: 200 }),
    ) as unknown as typeof fetch;
    const provider = siwcProvider({
      baseUrl: 'http://127.0.0.1:8791',
      secret: 's',
      fetchImpl,
    });
    const turn = await provider.stream(
      { system: 's', input: [], tools: [] },
      () => {},
    );
    expect(turn.text).toBe('Hello world');
  });
});

describe('the tool loop', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('runs a tool and then answers, on the mock provider', async () => {
    const events: Event[] = [];
    const result = await runTutorLoop({
      provider: mockProvider(),
      system: 'system prompt',
      history: [],
      message: 'Explain the somatic system.',
      toolContext: context,
      onEvent: (e) => events.push(e),
    });
    expect(result.toolCalls.length).toBeGreaterThanOrEqual(1);
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.truncated).toBe(false);
    expect(events.some((e) => e.type === 'delta')).toBe(true);
    expect(events.some((e) => e.type === 'tool')).toBe(true);
  });

  it('returns a short student-facing mock reply after running a tool', async () => {
    const result = await runTutorLoop({
      provider: mockProvider(),
      system: 's',
      history: [],
      message: 'hi',
      toolContext: context,
    });
    expect(result.text).toBe(
      'Mock tutor reply. I checked the study materials.',
    );
    expect(result.text).not.toContain('{');
    expect(result.toolCalls[0]!.ok).toBe(true);
  });

  it('stops after a plain text turn with no tools', async () => {
    const provider = {
      name: 'mock' as const,
      stream: vi.fn(async () => ({ text: 'Just an answer.', toolCalls: [] })),
    };
    const result = await runTutorLoop({
      provider,
      system: 's',
      history: [],
      message: 'hi',
      toolContext: context,
    });
    expect(result.text).toBe('Just an answer.');
    expect(result.toolCalls).toEqual([]);
    expect(provider.stream).toHaveBeenCalledTimes(1);
  });

  it('stops after the ceiling and says so, rather than looping forever', async () => {
    const provider = {
      name: 'mock' as const,
      stream: vi.fn(async (_request: ProviderRequest) => ({
        text: '',
        toolCalls: [{ id: 'c', name: 'get_topic', arguments: '{}' }],
      })),
    };
    const result = await runTutorLoop({
      provider,
      system: 's',
      history: [],
      message: 'hi',
      toolContext: context,
    });
    expect(provider.stream).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS);
    expect(result.truncated).toBe(true);
    expect(result.text).toMatch(/one thing at a time/);
  });

  it('reports an unknown tool back to the model instead of crashing', async () => {
    let turn = 0;
    const provider = {
      name: 'mock' as const,
      stream: vi.fn(async (_request: ProviderRequest) => {
        turn += 1;
        return turn === 1
          ? {
              text: '',
              toolCalls: [
                { id: 'c', name: 'delete_everything', arguments: '{}' },
              ],
            }
          : { text: 'Understood.', toolCalls: [] };
      }),
    };
    const result = await runTutorLoop({
      provider,
      system: 's',
      history: [],
      message: 'hi',
      toolContext: context,
    });
    expect(result.toolCalls[0]).toMatchObject({
      name: 'delete_everything',
      ok: false,
    });
    expect(result.toolCalls[0]!.output).toContain('no tool called');
    expect(result.text).toBe('Understood.');
  });

  it('passes prior history into the request', async () => {
    const stream = vi.fn(async (_request: ProviderRequest) => ({
      text: 'ok',
      toolCalls: [],
    }));
    await runTutorLoop({
      provider: { name: 'mock', stream },
      system: 's',
      history: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'second' },
      ],
      message: 'third',
      toolContext: context,
    });
    const request = stream.mock.calls[0]![0];
    expect(request.input.map((item) => item.content)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });

  it('includes the tool schemas so the model can choose a tool', async () => {
    const stream = vi.fn(async (_request: ProviderRequest) => ({
      text: 'ok',
      toolCalls: [],
    }));
    await runTutorLoop({
      provider: { name: 'mock', stream },
      system: 's',
      history: [],
      message: 'hi',
      toolContext: context,
    });
    expect(stream.mock.calls[0]![0].tools.map((tool) => tool.name)).toContain(
      'grade_frq',
    );
  });
});
