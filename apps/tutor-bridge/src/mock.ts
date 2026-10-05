/**
 * A deterministic stand-in for the Responses API.
 *
 * The point is not to imitate a model, it is to drive the *real* loop in the web
 * app: the first turn emits a tool call, and once the web app has executed the tool
 * and sent the result back, the second turn emits final text. Anything less would
 * leave the tool loop untested.
 *
 * It deliberately knows nothing about what the tools mean. It picks the first tool
 * the caller advertised and calls it with no arguments, which is enough to prove
 * the loop works without the bridge pretending to be a tutor.
 */

export type MockInput = { type?: string; [key: string]: unknown };
export type MockTool = { name?: string; [key: string]: unknown };

export type MockRequest = {
  input?: MockInput[];
  tools?: MockTool[];
  /** Read only so a caller can identify the turn; never used to choose behaviour. */
  metadata?: Record<string, unknown>;
};

export type MockScript = {
  kind: 'tool_call' | 'text';
  toolName?: string;
  callId?: string;
  text: string;
};

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Call ids must be stable across a run so a rerun produces identical output. */
function stableCallId(toolName: string): string {
  let hash = 0;
  for (const character of toolName)
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return `call_mock_${hash.toString(16).padStart(8, '0')}`;
}

/**
 * Decide what this turn should emit. A tool result anywhere in the input means the
 * loop already ran a tool, so this turn is the answer.
 */
export function scriptFor(request: MockRequest): MockScript {
  const input = request.input ?? [];
  const answered = input.some((item) => item.type === 'function_call_output');
  const firstTool = request.tools?.[0];
  const toolName =
    typeof firstTool?.name === 'string' ? firstTool.name : 'get_topic';

  if (!answered && firstTool) {
    return {
      kind: 'tool_call',
      toolName,
      callId: stableCallId(toolName),
      text: '',
    };
  }

  // Echo the tool result back so a test can assert the loop really carried data
  // across the bridge, rather than only that a response arrived.
  const output = input.find((item) => item.type === 'function_call_output');
  const summary =
    typeof output?.output === 'string' ? output.output : 'no result';
  return {
    kind: 'text',
    text: `Mock tutor reply. Tool result received: ${summary}`,
  };
}

export function mockStream(request: MockRequest): string {
  const script = scriptFor(request);
  const responseId = 'resp_mock';

  let stream = sse('response.created', {
    type: 'response.created',
    response: { id: responseId, status: 'in_progress', output: [] },
  });

  if (script.kind === 'tool_call') {
    stream += sse('response.output_item.done', {
      type: 'response.output_item.done',
      output_index: 0,
      item: {
        type: 'function_call',
        id: script.callId,
        call_id: script.callId,
        name: script.toolName,
        arguments: '{}',
      },
    });
  } else {
    // Split on a word boundary so the stream has more than one delta, which is what
    // the client's incremental rendering actually has to handle.
    const words = script.text.split(' ');
    words.forEach((word, index) => {
      stream += sse('response.output_text.delta', {
        type: 'response.output_text.delta',
        output_index: 0,
        delta: `${index === 0 ? '' : ' '}${word}`,
      });
    });
    stream += sse('response.output_item.done', {
      type: 'response.output_item.done',
      output_index: 0,
      item: {
        type: 'message',
        id: 'msg_mock',
        role: 'assistant',
        content: [{ type: 'output_text', text: script.text }],
      },
    });
  }

  stream += sse('response.completed', {
    type: 'response.completed',
    response: { id: responseId, status: 'completed', output: [] },
  });

  return stream;
}

/** The same answer as a single JSON body, for callers that do not want a stream. */
export function mockJson(request: MockRequest): unknown {
  const script = scriptFor(request);
  return {
    id: 'resp_mock',
    status: 'completed',
    output:
      script.kind === 'tool_call'
        ? [
            {
              type: 'function_call',
              id: script.callId,
              call_id: script.callId,
              name: script.toolName,
              arguments: '{}',
            },
          ]
        : [
            {
              type: 'message',
              role: 'assistant',
              content: [{ type: 'output_text', text: script.text }],
            },
          ],
  };
}
