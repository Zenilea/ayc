import { mockStream } from '@ayc/tutor-bridge/mock';
import type { MockInput, MockTool } from '@ayc/tutor-bridge/mock';
import { anthropicMessagesUrl, anthropicProvider } from './anthropic';
import { geminiProvider } from './gemini';
import { defaultCredentialsPath } from './google-auth';

export type ToolCall = {
  id: string;
  name: string;
  arguments: string;
  /** Original provider part, retained for APIs that sign tool-call history. */
  rawPart?: Record<string, unknown>;
};

export type ProviderRequest = {
  system: string;
  input: Array<Record<string, unknown>>;
  tools: Array<{
    type: 'function';
    name: string;
    description: string;
    parameters: unknown;
  }>;
  signal?: AbortSignal;
};

export type FinishReason = 'complete' | 'cut_off' | 'blocked';
export type ProviderTurn = {
  /** Text the student should see. Empty on a turn that only asked for tools. */
  text: string;
  toolCalls: ToolCall[];
  finishReason?: FinishReason;
};

export type Event =
  | { type: 'delta'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'done'; turn: ProviderTurn }
  | { type: 'error'; message: string };

export interface TutorProvider {
  readonly name: 'siwc' | 'mock' | 'gemini' | 'anthropic';
  /** Streams one model turn, calling `onEvent` as it goes. */
  stream(
    request: ProviderRequest,
    onEvent: (event: Event) => void,
  ): Promise<ProviderTurn>;
}

type ParsedEvent =
  | { kind: 'delta'; text: string }
  | { kind: 'tool'; call: ToolCall }
  | { kind: 'completed' }
  | { kind: 'error'; message: string };

/**
 * Parse a Responses API SSE stream. Written here rather than pulled from a package
 * because the web app must not depend on the bridge's internals, and because this is
 * the one place a malformed chunk could otherwise be silently dropped.
 */
export function parseSseChunk(chunk: string): ParsedEvent[] {
  const parsed: ParsedEvent[] = [];
  for (const block of chunk.split('\n\n')) {
    const dataLines = block
      .split('\n')
      .filter((line) => line.startsWith('data:'));
    if (dataLines.length === 0) continue;
    const raw = dataLines.map((line) => line.slice(5).trim()).join('');
    if (raw.length === 0 || raw === '[DONE]') continue;

    let event: Record<string, unknown>;
    try {
      event = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsed.push({
        kind: 'error',
        message: 'Bridge sent a chunk that was not JSON.',
      });
      continue;
    }

    const type = event.type;
    if (
      type === 'response.output_text.delta' &&
      typeof event.delta === 'string'
    ) {
      parsed.push({ kind: 'delta', text: event.delta });
    } else if (type === 'response.output_item.done') {
      const item = event.item as
        | {
            type?: string;
            call_id?: string;
            id?: string;
            name?: string;
            arguments?: string;
          }
        | undefined;
      if (item?.type === 'function_call' && typeof item.name === 'string') {
        parsed.push({
          kind: 'tool',
          call: {
            id: item.call_id ?? item.id ?? 'call_unknown',
            name: item.name,
            arguments: item.arguments ?? '{}',
          },
        });
      }
    } else if (type === 'error') {
      const message =
        (event.message as string | undefined) ??
        'The bridge reported an error.';
      parsed.push({ kind: 'error', message });
    } else if (type === 'response.completed') {
      parsed.push({ kind: 'completed' });
    }
  }
  return parsed;
}

export type SiwcProviderOptions = {
  baseUrl: string;
  secret: string;
  fetchImpl?: typeof fetch;
};

/**
 * Talks to the local bridge, which holds the token. The web app never sees a
 * provider token, which is the whole reason the bridge exists.
 */
export function siwcProvider(options: SiwcProviderOptions): TutorProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    name: 'siwc',
    async stream(request, onEvent) {
      const response = await fetchImpl(`${options.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-ayc-bridge-secret': options.secret,
        },
        body: JSON.stringify({
          model: 'gpt-5',
          instructions: request.system,
          input: request.input,
          tools: request.tools,
          stream: true,
        }),
        signal: request.signal,
      });

      if (!response.ok) {
        // The bridge's own message is safe to pass on: it never contains a token, and
        // it is written specifically to explain the refusal to a human.
        const message =
          (await response.text()).slice(0, 300) ||
          `Bridge refused the request (${response.status}).`;
        onEvent({ type: 'error', message });
        throw new Error(message);
      }
      if (!response.body) throw new Error('Bridge returned no stream.');

      const turn: ProviderTurn = { text: '', toolCalls: [] };
      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let buffered = '';
      let failure: string | null = null;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        // Only whole SSE blocks are parsed; a partial block stays buffered.
        const boundary = buffered.lastIndexOf('\n\n');
        if (boundary === -1) continue;
        const complete = buffered.slice(0, boundary + 2);
        buffered = buffered.slice(boundary + 2);
        for (const event of parseSseChunk(complete)) {
          if (event.kind === 'delta') {
            turn.text += event.text;
            onEvent({ type: 'delta', text: event.text });
          } else if (event.kind === 'tool') {
            turn.toolCalls.push(event.call);
          } else if (event.kind === 'error') {
            failure = event.message;
            onEvent({ type: 'error', message: event.message });
          }
        }
      }
      // A stream that ends mid-block still has a complete first event in `buffered`.
      for (const event of parseSseChunk(buffered)) {
        if (event.kind === 'delta') turn.text += event.text;
        else if (event.kind === 'tool') turn.toolCalls.push(event.call);
        else if (event.kind === 'error') failure = event.message;
      }

      if (failure) throw new Error(failure);
      onEvent({ type: 'done', turn });
      return turn;
    },
  };
}

export type MockProviderOptions = { mode?: string };

/**
 * Deterministic provider for tests and for working on the app without a bridge
 * running. It emits one tool call and then answers, so the loop is exercised rather
 * than stubbed out. It is not a model and never pretends to be one.
 */
export function mockProvider(
  _options: MockProviderOptions = {},
): TutorProvider {
  return {
    name: 'mock',
    async stream(request, onEvent) {
      const turn: ProviderTurn = { text: '', toolCalls: [] };
      // mockStream returns a whole SSE body, so it is parsed in one go. Feeding it
      // through the same parser as the bridge keeps the mock honest: if the parser
      // is wrong, the mock breaks too rather than papering over it.
      for (const item of parseSseChunk(
        mockStream({
          input: request.input as MockInput[],
          tools: request.tools as MockTool[],
        }),
      )) {
        if (item.kind === 'delta') {
          turn.text += item.text;
          onEvent({ type: 'delta', text: item.text });
        } else if (item.kind === 'tool') {
          turn.toolCalls.push(item.call);
        } else if (item.kind === 'error') {
          throw new Error(item.message);
        }
      }
      onEvent({ type: 'done', turn });
      return turn;
    },
  };
}

export type ProviderChoice =
  | { kind: 'mock' }
  | { kind: 'siwc'; baseUrl: string; secret: string }
  | {
      kind: 'gemini';
      project?: string;
      location: string;
      model: string;
      credentialsPath?: string;
      timeoutMs: number;
    }
  | {
      kind: 'anthropic';
      apiKey?: string;
      model: string;
      messagesUrl?: string;
      timeoutMs: number;
    };

export type GeminiProviderChoice = Extract<ProviderChoice, { kind: 'gemini' }>;

/** Resolve the Vertex settings shared by tutor replies and FRQ grading. */
export function resolveGeminiConfig(
  env: Record<string, string | undefined>,
  modelOverride?: string,
): GeminiProviderChoice {
  const timeoutMs = Number(env.AYC_TUTOR_UPSTREAM_TIMEOUT_MS);
  return {
    kind: 'gemini',
    project: env.AYC_GCP_PROJECT?.trim() || undefined,
    location: env.AYC_GCP_LOCATION?.trim() || 'global',
    model:
      modelOverride?.trim() ||
      env.AYC_GEMINI_MODEL?.trim() ||
      'gemini-3.8-flash',
    credentialsPath: defaultCredentialsPath(env),
    timeoutMs:
      Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 120_000,
  };
}

export type AnthropicProviderChoice = Extract<
  ProviderChoice,
  { kind: 'anthropic' }
>;

/** Resolve the Claude settings shared by tutor replies and FRQ grading. */
export function resolveAnthropicConfig(
  env: Record<string, string | undefined>,
  modelOverride?: string,
): AnthropicProviderChoice {
  const timeoutMs = Number(env.AYC_TUTOR_UPSTREAM_TIMEOUT_MS);
  return {
    kind: 'anthropic',
    apiKey: env.ANTHROPIC_API_KEY?.trim() || undefined,
    ...(env.ANTHROPIC_BASE_URL?.trim()
      ? { messagesUrl: anthropicMessagesUrl(env.ANTHROPIC_BASE_URL) }
      : {}),
    model:
      modelOverride?.trim() ||
      env.AYC_ANTHROPIC_MODEL?.trim() ||
      'claude-haiku-5-5',
    timeoutMs:
      Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 120_000,
  };
}

/**
 * Automated tests and e2e stay deterministic by default. Other runs default to
 * Claude Haiku 5.5 through the Claude API (ADR-0007). Gemini on Vertex is archived
 * but still selectable with `gemini`; `chatgpt` selects the existing local bridge.
 */
export function resolveProvider(
  env: Record<string, string | undefined> = process.env,
): ProviderChoice {
  const secret = env.AYC_TUTOR_SECRET?.trim();
  const configured = env.AYC_TUTOR_PROVIDER?.trim() || undefined;
  if (
    configured &&
    !['mock', 'gemini', 'chatgpt', 'siwc', 'anthropic'].includes(configured)
  ) {
    throw new Error(
      'Invalid AYC_TUTOR_PROVIDER. Use anthropic, gemini or chatgpt.',
    );
  }
  if (configured === 'gemini') return resolveGeminiConfig(env);
  if (
    configured === 'anthropic' ||
    (!configured && env.NODE_ENV !== 'test' && env.AYC_DATA_DIR !== 'memory')
  ) {
    const choice = resolveAnthropicConfig(env);
    if (!choice.apiKey) {
      if (env.NODE_ENV === 'production') {
        throw new ProviderConfigurationError(
          'The tutor is configured for Claude, but ANTHROPIC_API_KEY is missing.',
        );
      }
      return { kind: 'mock' };
    }
    return choice;
  }
  if (configured === 'chatgpt' || configured === 'siwc') {
    if (!secret) {
      if (env.NODE_ENV === 'production') {
        throw new ProviderConfigurationError(
          'The tutor is configured for ChatGPT, but AYC_TUTOR_SECRET is missing.',
        );
      }
      return { kind: 'mock' };
    }
    return {
      kind: 'siwc',
      baseUrl: env.AYC_BRIDGE_URL?.trim() || 'http://127.0.0.1:8791',
      secret,
    };
  }
  // Only `mock`, or an unset provider in a test or in-memory run, reaches here.
  if (env.NODE_ENV === 'production') {
    throw new ProviderConfigurationError(
      'AYC_TUTOR_PROVIDER=mock is not allowed in production.',
    );
  }
  return { kind: 'mock' };
}

export class ProviderConfigurationError extends Error {}

export function providerFor(
  choice: ProviderChoice,
  fetchImpl?: typeof fetch,
): TutorProvider {
  if (choice.kind === 'mock') return mockProvider();
  if (choice.kind === 'siwc')
    return siwcProvider({
      baseUrl: choice.baseUrl,
      secret: choice.secret,
      fetchImpl,
    });
  if (choice.kind === 'anthropic') return anthropicProvider(choice, fetchImpl);
  return geminiProvider(choice, fetchImpl);
}
