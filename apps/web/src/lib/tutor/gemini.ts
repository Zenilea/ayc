import type {
  FinishReason,
  ProviderRequest,
  ProviderTurn,
  ToolCall,
  TutorProvider,
  Event,
} from './provider';
import {
  defaultCredentialsPath,
  quotaProject,
  vertexAuth,
  vertexHeaders,
  type AdcCredentials,
} from './google-auth';

export const GEMINI_MODELS = [
  'gemini-3.1-pro-preview',
  'gemini-3.8-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
] as const;
export type GeminiModel = (typeof GEMINI_MODELS)[number];

export type GeminiProviderOptions = {
  project?: string;
  location: string;
  model: string;
  credentialsPath?: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  loadCredentials?: () => Promise<AdcCredentials>;
  now?: () => number;
};

type GeminiPart = Record<string, unknown> & {
  text?: unknown;
  functionCall?: { name?: unknown; args?: unknown };
};

export function geminiContents(input: Array<Record<string, unknown>>) {
  const contents: Array<{
    role: 'user' | 'model';
    parts: Array<Record<string, unknown>>;
  }> = [];
  const callNames: string[] = [];
  for (let index = 0; index < input.length;) {
    const item = input[index]!;
    if (item.type === 'function_call') {
      const parts: Array<Record<string, unknown>> = [];
      while (input[index]?.type === 'function_call') {
        const call = input[index]!;
        const args = (() => {
          try {
            return JSON.parse(
              typeof call.arguments === 'string' ? call.arguments : '{}',
            ) as unknown;
          } catch {
            return {};
          }
        })();
        parts.push(
          call.rawPart && typeof call.rawPart === 'object'
            ? (call.rawPart as Record<string, unknown>)
            : { functionCall: { name: call.name, args } },
        );
        callNames.push(
          typeof call.name === 'string' ? call.name : 'unknown_tool',
        );
        index += 1;
      }
      contents.push({ role: 'model', parts });
    } else if (item.type === 'function_call_output') {
      const parts: Array<Record<string, unknown>> = [];
      while (input[index]?.type === 'function_call_output') {
        const output = input[index]!;
        let result: unknown = output.output;
        try {
          result = JSON.parse(
            typeof output.output === 'string' ? output.output : '',
          );
        } catch {
          /* preserve plain text tool output */
        }
        const name =
          typeof output.name === 'string'
            ? output.name
            : (callNames.shift() ?? 'unknown_tool');
        if (typeof output.name === 'string') callNames.shift();
        parts.push({ functionResponse: { name, response: { result } } });
        index += 1;
      }
      contents.push({ role: 'user', parts });
    } else if (typeof item.content === 'string') {
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.content }],
      });
      index += 1;
    } else {
      index += 1;
    }
  }
  return contents;
}

function parseGeminiBlock(
  raw: string,
): Array<{ text?: string; call?: ToolCall; finishReason?: FinishReason }> {
  let parsed: {
    candidates?: Array<{
      content?: { parts?: GeminiPart[] };
      finishReason?: string;
    }>;
    error?: unknown;
  };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return [];
  }
  if (parsed.error) throw new Error('Gemini returned an error response.');
  const parts = parsed.candidates?.[0]?.content?.parts ?? [];
  const candidate = parsed.candidates?.[0];
  const events: Array<{
    text?: string;
    call?: ToolCall;
    finishReason?: FinishReason;
  }> = [];
  for (const part of parts) {
    if (typeof part.text === 'string') events.push({ text: part.text });
    if (part.functionCall && typeof part.functionCall.name === 'string') {
      events.push({
        call: {
          id: `gemini-call-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args ?? {}),
          rawPart: structuredClone(part) as Record<string, unknown>,
        },
      });
    }
  }
  if (candidate?.finishReason) {
    const finishReason: FinishReason | undefined =
      candidate.finishReason === 'MAX_TOKENS'
        ? 'cut_off'
        : candidate.finishReason === 'SAFETY' ||
            candidate.finishReason === 'BLOCKLIST' ||
            candidate.finishReason === 'PROHIBITED_CONTENT'
          ? 'blocked'
          : 'complete';
    events.push({ finishReason });
  }
  return events;
}

async function* sseData(response: Response): AsyncGenerator<string> {
  if (!response.body) throw new Error('empty');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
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
        const block = buffered.slice(0, boundary);
        buffered = buffered.slice(boundary + 2);
        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n');
        if (data && data !== '[DONE]') yield data;
      }
      if (done) break;
    }
    if (buffered.trim()) {
      const data = buffered
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (data && data !== '[DONE]') yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

export function geminiProvider(
  options: GeminiProviderOptions,
  fetchImpl = options.fetchImpl ?? fetch,
): TutorProvider {
  if (!(GEMINI_MODELS as readonly string[]).includes(options.model)) {
    throw new Error(
      `Invalid AYC_GEMINI_MODEL "${options.model}". Allowed values: ${GEMINI_MODELS.join(', ')}.`,
    );
  }
  const credentialsPath = options.credentialsPath ?? defaultCredentialsPath();
  const auth = vertexAuth({
    credentialsPath,
    fetchImpl: options.fetchImpl,
    loadCredentials: options.loadCredentials,
    now: options.now,
  });

  return {
    name: 'gemini',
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
        const credential = await auth.credentials();
        const project = options.project || quotaProject(credential);
        if (!project)
          throw new Error('Gemini is not set up. See docs/tutor.md.');
        const token = await auth.accessToken();
        const host =
          options.location === 'global'
            ? 'https://aiplatform.googleapis.com'
            : `https://${options.location}-aiplatform.googleapis.com`;
        const url = `${host}/v1/projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(options.location)}/publishers/google/models/${encodeURIComponent(options.model)}:streamGenerateContent?alt=sse`;
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: vertexHeaders(token, project),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.system }] },
            contents: geminiContents(request.input),
            tools: [
              {
                functionDeclarations: request.tools.map(
                  ({ name, description, parameters }) => ({
                    name,
                    description,
                    parameters,
                  }),
                ),
              },
            ],
            generationConfig: { maxOutputTokens: 2048 },
          }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('upstream refused request');
        const turn: ProviderTurn = { text: '', toolCalls: [] };
        let finishReason: FinishReason = 'complete';
        for await (const raw of sseData(response)) {
          for (const event of parseGeminiBlock(raw)) {
            if (event.text !== undefined) {
              turn.text += event.text;
              onEvent({ type: 'delta', text: event.text });
            }
            if (event.call) {
              turn.toolCalls.push(event.call);
            }
            if (event.finishReason) finishReason = event.finishReason;
          }
        }
        turn.finishReason = finishReason;
        onEvent({ type: 'done', turn });
        return turn;
      } catch (failure) {
        const message =
          failure instanceof Error &&
          (failure.message.startsWith('Gemini is not set up.') ||
            failure.message.startsWith('Gemini credentials are invalid.') ||
            failure.message.startsWith('Invalid AYC_GEMINI_MODEL'))
            ? failure.message
            : 'The tutor could not reach Gemini.';
        onEvent({ type: 'error', message });
        // Drop the original cause because fetch and OAuth errors may contain credentials.
        /* eslint-disable preserve-caught-error */
        throw new Error(message, {
          cause: new Error('Gemini provider failure was redacted.'),
        });
        /* eslint-enable preserve-caught-error */
      } finally {
        clearTimeout(timeout);
        request.signal?.removeEventListener('abort', abortFromRequest);
      }
    },
  };
}
