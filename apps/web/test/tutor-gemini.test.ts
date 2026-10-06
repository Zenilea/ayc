import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GoogleAccessTokenProvider,
  readAdcCredentials,
  vertexAuth,
} from '../src/lib/tutor/google-auth';
import { geminiContents, geminiProvider } from '../src/lib/tutor/gemini';
import { runTutorLoop } from '../src/lib/tutor/loop';
import type { Event } from '../src/lib/tutor/provider';

const context = {
  userId: '00000000-0000-0000-0000-000000000001',
  course: 'psychology',
  topicId: '1.1',
};
const directories: string[] = [];

async function credentialFile(data: unknown): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'ayc-gemini-test-'));
  directories.push(directory);
  const file = join(directory, 'adc.json');
  await writeFile(file, JSON.stringify(data), { mode: 0o600 });
  return file;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('Google ADC token exchange', () => {
  it('retries ADC loading after a rejected credentials read', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'ayc-gemini-retry-'));
    directories.push(directory);
    const file = join(directory, 'adc.json');
    const auth = vertexAuth({ credentialsPath: file });

    await expect(auth.credentials()).rejects.toThrow(
      'Gemini is not set up. See docs/tutor.md.',
    );
    await writeFile(
      file,
      JSON.stringify({
        type: 'authorized_user',
        client_id: 'retry-client',
        client_secret: 'retry-secret',
        refresh_token: 'retry-refresh',
      }),
      { mode: 0o600 },
    );
    await expect(auth.credentials()).resolves.toMatchObject({
      type: 'authorized_user',
      client_id: 'retry-client',
    });
  });

  it('exchanges authorized_user refresh credentials and caches the access token', async () => {
    const file = await credentialFile({
      type: 'authorized_user',
      client_id: 'test-client',
      client_secret: 'test-secret',
      refresh_token: 'test-refresh',
      quota_project_id: 'ayc-test-project',
    });
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        expect(init?.method).toBe('POST');
        expect(String(init?.body)).toContain('grant_type=refresh_token');
        expect(String(init?.body)).toContain('refresh_token=test-refresh');
        return Response.json({ access_token: 'access-one', expires_in: 3600 });
      },
    ) as unknown as typeof fetch;
    const auth = new GoogleAccessTokenProvider({
      fetchImpl,
      loadCredentials: () => readAdcCredentials(file),
    });
    await expect(
      Promise.all([auth.getAccessToken(), auth.getAccessToken()]),
    ).resolves.toEqual(['access-one', 'access-one']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await auth.getAccessToken();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('creates a signed service-account assertion and exchanges it', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const file = await credentialFile({
      type: 'service_account',
      client_email: 'ayc-test@example.iam.gserviceaccount.com',
      private_key: privateKey
        .export({ type: 'pkcs8', format: 'pem' })
        .toString(),
      quota_project_id: 'ayc-test-project',
    });
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get('grant_type')).toBe(
          'urn:ietf:params:oauth:grant-type:jwt-bearer',
        );
        const assertion = body.get('assertion')!;
        const [header, claims, signature] = assertion.split('.');
        expect(
          JSON.parse(Buffer.from(header!, 'base64url').toString()),
        ).toMatchObject({ alg: 'RS256', typ: 'JWT' });
        expect(
          JSON.parse(Buffer.from(claims!, 'base64url').toString()),
        ).toMatchObject({
          iss: 'ayc-test@example.iam.gserviceaccount.com',
          scope: 'https://www.googleapis.com/auth/cloud-platform',
        });
        expect(signature).toBeTruthy();
        return Response.json({
          access_token: 'service-access',
          expires_in: 3600,
        });
      },
    ) as unknown as typeof fetch;
    const auth = new GoogleAccessTokenProvider({
      fetchImpl,
      loadCredentials: () => readAdcCredentials(file),
    });
    await expect(auth.getAccessToken()).resolves.toBe('service-access');
  });

  it('single-flights concurrent refreshes', async () => {
    const loadCredentials = async () => ({
      type: 'authorized_user' as const,
      client_id: 'id',
      client_secret: 'secret',
      refresh_token: 'refresh',
    });
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetchImpl = vi.fn(async () => pending) as unknown as typeof fetch;
    const auth = new GoogleAccessTokenProvider({ fetchImpl, loadCredentials });
    const first = auth.getAccessToken();
    const second = auth.getAccessToken();
    release(Response.json({ access_token: 'shared-access', expires_in: 3600 }));
    await expect(Promise.all([first, second])).resolves.toEqual([
      'shared-access',
      'shared-access',
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refreshes five minutes before expiry', async () => {
    let now = 1_000_000;
    let exchange = 0;
    const fetchImpl = vi.fn(async () => {
      exchange += 1;
      return Response.json({
        access_token: `access-${exchange}`,
        expires_in: 600,
      });
    }) as unknown as typeof fetch;
    const auth = new GoogleAccessTokenProvider({
      fetchImpl,
      now: () => now,
      loadCredentials: async () => ({
        type: 'authorized_user',
        client_id: 'id',
        client_secret: 'secret',
        refresh_token: 'refresh',
      }),
    });
    await auth.getAccessToken();
    now += 301_000;
    await auth.getAccessToken();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('Gemini Vertex AI provider', () => {
  const options = (
    overrides: Partial<Parameters<typeof geminiProvider>[0]> = {},
  ) => ({
    project: 'ayc-test-project',
    location: 'global',
    model: 'gemini-3.8-flash',
    timeoutMs: 120_000,
    loadCredentials: async () => ({
      type: 'authorized_user' as const,
      client_id: 'id',
      client_secret: 'test-secret',
      refresh_token: 'test-refresh',
    }),
    ...overrides,
  });

  it('rejects models outside the exact allowlist', () => {
    expect(() =>
      geminiProvider(options({ model: 'gemini-3.8-flash-preview' })),
    ).toThrow(/Invalid AYC_GEMINI_MODEL/);
  });

  it('groups parallel function calls and their responses into single model turns', () => {
    const contents = geminiContents([
      { type: 'function_call', name: 'get_topic', arguments: '{"id":"1.1"}' },
      { type: 'function_call', name: 'get_question', arguments: '{"id":"q1"}' },
      { type: 'function_call_output', output: '{"topic":"1.1"}' },
      { type: 'function_call_output', output: '{"question":"q1"}' },
    ]);
    expect(contents).toEqual([
      {
        role: 'model',
        parts: [
          { functionCall: { name: 'get_topic', args: { id: '1.1' } } },
          { functionCall: { name: 'get_question', args: { id: 'q1' } } },
        ],
      },
      {
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: 'get_topic',
              response: { result: { topic: '1.1' } },
            },
          },
          {
            functionResponse: {
              name: 'get_question',
              response: { result: { question: 'q1' } },
            },
          },
        ],
      },
    ]);
  });

  it('groups three consecutive function calls and responses by role', () => {
    const contents = geminiContents([
      { type: 'function_call', name: 'get_topic', arguments: '{}' },
      { type: 'function_call', name: 'get_question', arguments: '{}' },
      { type: 'function_call', name: 'get_progress', arguments: '{}' },
      { type: 'function_call_output', output: '{"topic":"1.1"}' },
      { type: 'function_call_output', output: '{"question":"q1"}' },
      { type: 'function_call_output', output: '{"progress":0.5}' },
    ]);

    expect(contents).toHaveLength(2);
    expect(contents[0]).toMatchObject({
      role: 'model',
      parts: [
        { functionCall: { name: 'get_topic' } },
        { functionCall: { name: 'get_question' } },
        { functionCall: { name: 'get_progress' } },
      ],
    });
    expect(contents[1]).toMatchObject({
      role: 'user',
      parts: [
        { functionResponse: { name: 'get_topic' } },
        { functionResponse: { name: 'get_question' } },
        { functionResponse: { name: 'get_progress' } },
      ],
    });
  });

  it('streams SSE text split across network chunks', async () => {
    const blocks = [
      'data: {"candidates":[{"content":{"parts":[{"text":"Hello "}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"there"}]}}]}\n\n',
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode(blocks[0]!.slice(0, 14)));
        controller.enqueue(encoder.encode(blocks[0]!.slice(14) + blocks[1]!));
        controller.close();
      },
    });
    const fetchImpl = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('oauth2.googleapis.com')
        ? Response.json({ access_token: 'safe-access', expires_in: 3600 })
        : new Response(stream),
    ) as unknown as typeof fetch;
    const provider = geminiProvider(options({ fetchImpl }));
    const events: Event[] = [];
    const turn = await provider.stream(
      { system: 'system', input: [{ role: 'user', content: 'hi' }], tools: [] },
      (event) => events.push(event),
    );
    expect(turn.text).toBe('Hello there');
    expect(events.filter((event) => event.type === 'delta')).toEqual([
      { type: 'delta', text: 'Hello ' },
      { type: 'delta', text: 'there' },
    ]);
  });

  it('aborts Vertex generation when the client request is cancelled', async () => {
    const requestAbort = new AbortController();
    let enteredVertex!: () => void;
    const atVertex = new Promise<void>((resolve) => {
      enteredVertex = resolve;
    });
    let upstreamSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        if (String(_url).includes('oauth2.googleapis.com')) {
          return Response.json({
            access_token: 'safe-access',
            expires_in: 3600,
          });
        }
        upstreamSignal = init?.signal ?? undefined;
        enteredVertex();
        return new Promise<Response>((_resolve, reject) => {
          upstreamSignal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        });
      },
    ) as unknown as typeof fetch;
    const provider = geminiProvider(options({ fetchImpl }));
    const pending = provider.stream(
      {
        system: 'system',
        input: [],
        tools: [],
        signal: requestAbort.signal,
      },
      () => undefined,
    );
    await atVertex;
    requestAbort.abort();
    await expect(pending).rejects.toThrow(/could not reach Gemini/);
    expect(upstreamSignal?.aborted).toBe(true);
  });

  it('replays a recorded Gemini 3 tool round with its raw thoughtSignature intact', async () => {
    const requests: Array<Record<string, unknown>> = [];
    let modelCalls = 0;
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url).includes('oauth2.googleapis.com'))
          return Response.json({
            access_token: 'safe-access',
            expires_in: 3600,
          });
        requests.push(
          JSON.parse(String(init?.body)) as Record<string, unknown>,
        );
        modelCalls += 1;
        const payload =
          modelCalls === 1
            ? {
                candidates: [
                  {
                    content: {
                      parts: [
                        {
                          functionCall: {
                            name: 'get_topic',
                            args: { topicId: '1.1' },
                          },
                          thoughtSignature:
                            'recorded-gemini-3-tool-round-signature',
                        },
                      ],
                    },
                  },
                ],
              }
            : {
                candidates: [
                  { content: { parts: [{ text: 'Here is the topic.' }] } },
                ],
              };
        return new Response(`data: ${JSON.stringify(payload)}\n\n`);
      },
    ) as unknown as typeof fetch;
    const provider = geminiProvider(options({ fetchImpl }));
    const events: Event[] = [];
    const result = await runTutorLoop({
      provider,
      system: 'system prompt',
      history: [],
      message: 'Explain this topic.',
      toolContext: context,
      onEvent: (event) => events.push(event),
    });
    expect(result.text).toBe('Here is the topic.');
    expect(events.filter((event) => event.type === 'delta')).toEqual([
      { type: 'delta', text: 'Here is the topic.' },
    ]);
    expect(events.filter((event) => event.type === 'tool')).toEqual([
      { type: 'tool', name: 'get_topic' },
    ]);
    const studentEvents = events.filter(
      (event) => event.type === 'delta' || event.type === 'tool',
    );
    expect(JSON.stringify(studentEvents)).not.toContain('topicId');
    expect(requests).toHaveLength(2);
    const second = requests[1]!;
    const contents = second.contents as Array<{
      role: string;
      parts: Array<Record<string, unknown>>;
    }>;
    expect(contents[1]!.role).toBe('model');
    expect(contents[1]!.parts).toEqual([
      {
        functionCall: { name: 'get_topic', args: { topicId: '1.1' } },
        thoughtSignature: 'recorded-gemini-3-tool-round-signature',
      },
    ]);
    expect(contents[2]!.role).toBe('user');
    expect(contents[2]!.parts[0]).toHaveProperty(
      'functionResponse.name',
      'get_topic',
    );
    expect(contents[2]!.parts[0]).toHaveProperty(
      'functionResponse.response.result.topicId',
      '1.1',
    );
    expect(second.generationConfig).toEqual({ maxOutputTokens: 2048 });
    expect(requests[0]!.systemInstruction).toEqual({
      parts: [{ text: 'system prompt' }],
    });
  });

  it('surfaces Gemini token cutoff and safety finish reasons', async () => {
    for (const [finishReason, expected] of [
      ['MAX_TOKENS', 'cut_off'],
      ['SAFETY', 'blocked'],
    ] as const) {
      const fetchImpl = vi.fn(async (url: string | URL | Request) =>
        String(url).includes('oauth2.googleapis.com')
          ? Response.json({ access_token: 'safe-access', expires_in: 3600 })
          : new Response(
              `data: ${JSON.stringify({
                candidates: [
                  { finishReason, content: { parts: [{ text: 'Partial' }] } },
                ],
              })}\n\n`,
            ),
      ) as unknown as typeof fetch;
      const provider = geminiProvider(options({ fetchImpl }));
      const turn = await provider.stream(
        { system: 'system', input: [], tools: [] },
        () => undefined,
      );
      expect(turn.finishReason).toBe(expected);
    }
  });

  it('uses project quota header, location endpoint, and does not expose secrets in errors or events', async () => {
    const secret = 'never-return-this-token-or-key';
    const fetchImpl = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url).includes('oauth2.googleapis.com'))
          return Response.json({ access_token: secret, expires_in: 3600 });
        expect(String(url)).toContain(
          'https://us-central1-aiplatform.googleapis.com/',
        );
        expect(
          (init?.headers as Record<string, string>)['x-goog-user-project'],
        ).toBe('ayc-test-project');
        return new Response(secret, { status: 403 });
      },
    ) as unknown as typeof fetch;
    const provider = geminiProvider(
      options({ location: 'us-central1', fetchImpl }),
    );
    const events: Event[] = [];
    const thrown = await provider
      .stream({ system: 's', input: [], tools: [] }, (event) =>
        events.push(event),
      )
      .then(
        () => new Error('Expected provider failure.'),
        (error: unknown) => error as Error,
      );
    expect(thrown.message).toBe('The tutor could not reach Gemini.');
    expect(thrown.message).not.toContain(secret);
    expect(thrown.message).not.toContain('test-secret');
    expect(thrown.message).not.toContain('test-refresh');
    expect(JSON.stringify(events)).not.toContain(secret);
    expect(JSON.stringify(events)).not.toContain('test-secret');
    expect(JSON.stringify(events)).not.toContain('test-refresh');
  });

  it('shows a short setup pointer when ADC is missing', async () => {
    const missingPath = join(tmpdir(), `ayc-gemini-missing-${Date.now()}.json`);
    const provider = geminiProvider(
      options({ credentialsPath: missingPath, loadCredentials: undefined }),
    );
    const events: Event[] = [];
    await expect(
      provider.stream({ system: 's', input: [], tools: [] }, (event) =>
        events.push(event),
      ),
    ).rejects.toThrow('Gemini is not set up. See docs/tutor.md.');
    expect(events).toContainEqual({
      type: 'error',
      message: 'Gemini is not set up. See docs/tutor.md.',
    });
  });

  it('shows the setup pointer when ADC has no quota project and no project is configured', async () => {
    const provider = geminiProvider(
      options({
        project: undefined,
        loadCredentials: async () => ({
          type: 'authorized_user',
          client_id: 'id',
          client_secret: 'secret',
          refresh_token: 'refresh',
        }),
      }),
    );
    const events: Event[] = [];
    await expect(
      provider.stream({ system: 's', input: [], tools: [] }, (event) =>
        events.push(event),
      ),
    ).rejects.toThrow('Gemini is not set up. See docs/tutor.md.');
    expect(events).toContainEqual({
      type: 'error',
      message: 'Gemini is not set up. See docs/tutor.md.',
    });
  });

  it('uses the ADC quota project when AYC_GCP_PROJECT is omitted', async () => {
    const file = await credentialFile({
      type: 'authorized_user',
      client_id: 'id',
      client_secret: 'secret',
      refresh_token: 'refresh',
      quota_project_id: 'quota-project',
    });
    let modelUrl = '';
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('oauth2.googleapis.com'))
        return Response.json({ access_token: 'access', expires_in: 3600 });
      modelUrl = String(url);
      return new Response(
        'data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n\n',
      );
    }) as unknown as typeof fetch;
    const provider = geminiProvider(
      options({
        project: undefined,
        credentialsPath: file,
        loadCredentials: undefined,
        fetchImpl,
      }),
    );
    await provider.stream({ system: 's', input: [], tools: [] }, () => {});
    expect(modelUrl).toContain('/projects/quota-project/');
  });
});
