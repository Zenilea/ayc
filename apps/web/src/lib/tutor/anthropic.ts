import type {
  Event,
  FinishReason,
  ProviderRequest,
  ProviderTurn,
  ToolCall,
  TutorProvider,
} from './provider';

export const ANTHROPIC_MODELS = ['claude-haiku-5-5'] as const;
export type AnthropicModel = (typeof ANTHROPIC_MODELS)[number];

export const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * The Messages endpoint for an optional `ANTHROPIC_BASE_URL`. Only the Claude API
 * itself or a loopback stand-in (for local end-to-end checks without a key) is
 * accepted, so a mistyped setting can never send the API key to another host.
 */
export function anthropicMessagesUrl(baseUrl?: string): string {
  const raw = baseUrl?.trim();
  if (!raw) return ANTHROPIC_MESSAGES_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid ANTHROPIC_BASE_URL: not a URL.');
  }
  const official =
    url.protocol === 'https:' && url.hostname === 'api.anthropic.com';
  const loopback =
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    LOOPBACK_HOSTS.has(url.hostname);
  if (!official && !loopback) {
    throw new Error(
      'Invalid ANTHROPIC_BASE_URL: use https://api.anthropic.com or a loopback address.',
    );
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/v1/messages`;
}

export type AnthropicProviderOptions = {
  apiKey?: string;
  model: string;
  messagesUrl?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
};

export function anthropicHeaders(apiKey: string): Record<string, string> {
  return {
    'x-api-key': apiKey,
    'anthropic-version': ANTHROPIC_VERSION,
    'content-type': 'application/json',
  };
}

export function isAnthropicModel(model: string): model is AnthropicModel {
  return (ANTHROPIC_MODELS as readonly string[]).includes(model);
}

type Block = Record<string, unknown>;
type Message = { role: 'user' | 'assistant'; content: Block[] };

/** Assistant blocks that must be replayed, unmodified, before a tool_use. */
const REPLAYED_BLOCK_TYPES = new Set(['thinking', 'redacted_thinking', 'text']);

/**
 * The blocks Claude produced before a tool call in the same turn (thinking with its
 * signature, redacted thinking, text), kept on the call's `rawPart`. The Messages
 * API rejects a tool-use history whose thinking blocks were dropped.
 */
function blocksBefore(rawPart: unknown): Block[] {
  if (!rawPart || typeof rawPart !== 'object') return [];
  const before = (rawPart as { anthropicBefore?: unknown }).anthropicBefore;
  if (!Array.isArray(before)) return [];
  return before.filter(
    (block): block is Block =>
      typeof block === 'object' &&
      block !== null &&
      REPLAYED_BLOCK_TYPES.has(String((block as Block).type)),
  );
}

function parseArguments(value: unknown): unknown {
  try {
    const parsed = JSON.parse(
      typeof value === 'string' ? value : '{}',
    ) as unknown;
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

/**
 * Converts the app's provider-neutral history into Messages API turns. A tool call
 * becomes an assistant `tool_use` block and its output a user `tool_result` block;
 * neighbouring blocks with the same role share one turn.
 */
export function anthropicMessages(
  input: Array<Record<string, unknown>>,
): Message[] {
  const blocks = input.flatMap(
    (item): Array<{ role: Message['role']; block: Block }> => {
      if (item.type === 'function_call') {
        return [
          ...blocksBefore(item.rawPart).map((block) => ({
            role: 'assistant' as const,
            block: structuredClone(block),
          })),
          {
            role: 'assistant',
            block: {
              type: 'tool_use',
              id: String(item.call_id ?? item.id ?? 'call_unknown'),
              name: typeof item.name === 'string' ? item.name : 'unknown_tool',
              input: parseArguments(item.arguments),
            },
          },
        ];
      }
      if (item.type === 'function_call_output') {
        return [
          {
            role: 'user',
            block: {
              type: 'tool_result',
              tool_use_id: String(item.call_id ?? 'call_unknown'),
              content: typeof item.output === 'string' ? item.output : '',
            },
          },
        ];
      }
      if (typeof item.content === 'string' && item.content.length > 0) {
        return [
          {
            role: item.role === 'assistant' ? 'assistant' : 'user',
            block: { type: 'text', text: item.content },
          },
        ];
      }
      return [];
    },
  );
  return blocks.reduce<Message[]>((messages, { role, block }) => {
    const previous = messages.at(-1);
    if (previous?.role === role) previous.content.push(block);
    else messages.push({ role, content: [block] });
    return messages;
  }, []);
}

async function* sseData(response: Response): AsyncGenerator<string> {
  if (!response.body) throw new Error('empty');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  const dataOf = (block: string) =>
    block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n');
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffered =
        `${buffered}${decoder.decode(value, { stream: !done })}`.replace(
          /\r\n/g,
          '\n',
        );
      let boundary: number;
      while ((boundary = buffered.indexOf('\n\n')) !== -1) {
        const data = dataOf(buffered.slice(0, boundary));
        buffered = buffered.slice(boundary + 2);
        if (data) yield data;
      }
      if (done) break;
    }
    const rest = dataOf(buffered);
    if (rest) yield rest;
  } finally {
    reader.releaseLock();
  }
}

function finishReasonOf(stopReason: unknown): FinishReason {
  if (stopReason === 'max_tokens') return 'cut_off';
  if (stopReason === 'refusal') return 'blocked';
  return 'complete';
}

const SAFE_MESSAGES = ['Claude is not set up.', 'Invalid AYC_ANTHROPIC_MODEL'];

export function anthropicProvider(
  options: AnthropicProviderOptions,
  fetchImpl = options.fetchImpl ?? fetch,
): TutorProvider {
  if (!isAnthropicModel(options.model)) {
    throw new Error(
      `Invalid AYC_ANTHROPIC_MODEL "${options.model}". Allowed values: ${ANTHROPIC_MODELS.join(', ')}.`,
    );
  }
  const model = options.model;
  return {
    name: 'anthropic',
    async stream(
      request: ProviderRequest,
      onEvent: (event: Event) => void,
    ): Promise<ProviderTurn> {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
      const abortFromRequest = () => controller.abort(request.signal?.reason);
      if (request.signal?.aborted) abortFromRequest();
      else
        request.signal?.addEventListener('abort', abortFromRequest, {
          once: true,
        });
      try {
        if (!options.apiKey)
          throw new Error('Claude is not set up. See docs/tutor.md.');
        const response = await fetchImpl(
          options.messagesUrl ?? ANTHROPIC_MESSAGES_URL,
          {
            method: 'POST',
            headers: anthropicHeaders(options.apiKey),
            // Never follow a redirect: it would resend the key and body to another origin.
            redirect: 'error',
            body: JSON.stringify({
              model,
              max_tokens: 2048,
              system: request.system,
              messages: anthropicMessages(request.input),
              tools: request.tools.map(({ name, description, parameters }) => ({
                name,
                description,
                input_schema: parameters,
              })),
              stream: true,
            }),
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error('upstream refused request');

        const turn: ProviderTurn = { text: '', toolCalls: [] };
        let finishReason: FinishReason = 'complete';
        const tools = new Map<
          number,
          { id: string; name: string; json: string }
        >();
        // Thinking, redacted thinking and text blocks, in order, since the last
        // tool_use; each tool call carries the ones before it for replay.
        const open = new Map<number, Block>();
        let pending: Block[] = [];
        for await (const raw of sseData(response)) {
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (event.type === 'error') throw new Error('upstream error');
          const index = typeof event.index === 'number' ? event.index : -1;
          if (event.type === 'content_block_start') {
            const block = event.content_block as Block | undefined;
            if (block?.type === 'tool_use' && typeof block.name === 'string')
              tools.set(index, {
                id: String(block.id ?? `claude-call-${index}`),
                name: block.name,
                json: '',
              });
            else if (block?.type === 'thinking')
              open.set(index, {
                type: 'thinking',
                thinking:
                  typeof block.thinking === 'string' ? block.thinking : '',
                signature:
                  typeof block.signature === 'string' ? block.signature : '',
              });
            else if (block?.type === 'redacted_thinking')
              open.set(index, structuredClone(block));
            else if (block?.type === 'text')
              open.set(index, {
                type: 'text',
                text: typeof block.text === 'string' ? block.text : '',
              });
          } else if (event.type === 'content_block_delta') {
            const delta = event.delta as Block | undefined;
            if (
              delta?.type === 'text_delta' &&
              typeof delta.text === 'string'
            ) {
              turn.text += delta.text;
              onEvent({ type: 'delta', text: delta.text });
              const textBlock = open.get(index);
              if (textBlock?.type === 'text')
                textBlock.text = `${String(textBlock.text)}${delta.text}`;
            } else if (
              delta?.type === 'thinking_delta' &&
              typeof delta.thinking === 'string'
            ) {
              const thinking = open.get(index);
              if (thinking?.type === 'thinking')
                thinking.thinking = `${String(thinking.thinking)}${delta.thinking}`;
            } else if (
              delta?.type === 'signature_delta' &&
              typeof delta.signature === 'string'
            ) {
              const thinking = open.get(index);
              if (thinking?.type === 'thinking')
                thinking.signature = `${String(thinking.signature)}${delta.signature}`;
            } else if (
              delta?.type === 'input_json_delta' &&
              typeof delta.partial_json === 'string'
            ) {
              const tool = tools.get(index);
              if (tool) tool.json += delta.partial_json;
            }
          } else if (event.type === 'content_block_stop') {
            const tool = tools.get(index);
            const block = open.get(index);
            if (tool) {
              const call: ToolCall = {
                id: tool.id,
                name: tool.name,
                arguments: JSON.stringify(parseArguments(tool.json || '{}')),
                ...(pending.length
                  ? { rawPart: { anthropicBefore: pending } }
                  : {}),
              };
              pending = [];
              turn.toolCalls.push(call);
              tools.delete(index);
            } else if (block) {
              // The API rejects empty text blocks, so those are not replayed.
              if (block.type !== 'text' || String(block.text).length > 0)
                pending.push(block);
              open.delete(index);
            }
          } else if (event.type === 'message_delta') {
            const delta = event.delta as Block | undefined;
            if (delta?.stop_reason)
              finishReason = finishReasonOf(delta.stop_reason);
          }
        }
        turn.finishReason = finishReason;
        onEvent({ type: 'done', turn });
        return turn;
      } catch (failure) {
        const message =
          failure instanceof Error &&
          SAFE_MESSAGES.some((prefix) => failure.message.startsWith(prefix))
            ? failure.message
            : 'The tutor could not reach Claude.';
        onEvent({ type: 'error', message });
        // Drop the original cause because fetch errors may echo request headers.
        /* eslint-disable preserve-caught-error */
        throw new Error(message, {
          cause: new Error('Anthropic provider failure was redacted.'),
        });
        /* eslint-enable preserve-caught-error */
      } finally {
        clearTimeout(timeout);
        request.signal?.removeEventListener('abort', abortFromRequest);
      }
    },
  };
}

export type AnthropicStructuredRequest = {
  apiKey: string;
  model: string;
  messagesUrl?: string;
  system: string;
  prompt: string;
  toolName: string;
  inputSchema: unknown;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
};

/**
 * One non-streaming call that forces a single tool, so the reply is a JSON object
 * matching `inputSchema`. Returns that object, or null if the reply has none.
 * Throws a plain error on a non-2xx status.
 */
export async function anthropicStructured(
  request: AnthropicStructuredRequest,
): Promise<unknown> {
  const response = await (request.fetchImpl ?? fetch)(
    request.messagesUrl ?? ANTHROPIC_MESSAGES_URL,
    {
      method: 'POST',
      headers: anthropicHeaders(request.apiKey),
      // Never follow a redirect: it would resend the key and body to another origin.
      redirect: 'error',
      body: JSON.stringify({
        model: request.model,
        max_tokens: 2048,
        // Claude Haiku 5.5 rejects `temperature` ("deprecated for this model").
        system: request.system,
        messages: [{ role: 'user', content: request.prompt }],
        tools: [
          {
            name: request.toolName,
            description: 'Record the result.',
            input_schema: request.inputSchema,
          },
        ],
        tool_choice: { type: 'tool', name: request.toolName },
      }),
      signal: AbortSignal.timeout(request.timeoutMs),
    },
  );
  if (!response.ok) throw new Error('upstream refused request');
  const payload = (await response.json()) as { content?: Block[] };
  const block = payload.content?.find(
    (item) => item.type === 'tool_use' && item.name === request.toolName,
  );
  return block?.input ?? null;
}
