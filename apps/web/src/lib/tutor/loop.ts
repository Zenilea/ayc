import { findTool, parseToolArguments, toolSchemas } from './tool-registry';
import type { ToolContext } from './tool-types';
import type { Event, ProviderTurn, TutorProvider } from './provider';

/**
 * Ceiling on model turns in one reply, including turns that return tool calls.
 */
export const MAX_TOOL_ROUNDS = 6;
export const MAX_TOOL_CALLS_PER_TURN = 4;
export const MAX_TOOL_CALLS_PER_REQUEST = 8;

export type LoopInput = {
  provider: TutorProvider;
  system: string;
  /** Prior turns, oldest first. */
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  message: string;
  toolContext: ToolContext;
  onEvent?: (event: Event) => void;
  signal?: AbortSignal;
};

export type LoopResult = {
  /** Everything the student saw this turn, across all rounds. */
  text: string;
  toolCalls: Array<{
    name: string;
    args: Record<string, unknown>;
    ok: boolean;
    output: string;
  }>;
  rounds: number;
  /** Set when the loop stopped because it ran out of rounds. */
  truncated: boolean;
  finishReason: 'complete' | 'cut_off' | 'blocked' | 'round_limit';
};

export async function runTutorLoop(input: LoopInput): Promise<LoopResult> {
  const emit = input.onEvent ?? (() => {});
  const schemas = toolSchemas();
  const results: LoopResult['toolCalls'] = [];
  let text = '';
  let executedCalls = 0;
  let openQuestionId: string | null =
    input.toolContext.pendingQuestionId ?? null;
  const toolContext = {
    ...input.toolContext,
    requestState: { misconceptionWrites: 0 },
  };

  const inputItems: Array<Record<string, unknown>> = [
    ...input.history.map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
    { role: 'user', content: input.message },
  ];

  for (let round = 1; round <= MAX_TOOL_ROUNDS; round += 1) {
    input.signal?.throwIfAborted();
    const turn: ProviderTurn = await input.provider.stream(
      {
        system: input.system,
        input: inputItems,
        tools: schemas,
        signal: input.signal,
      },
      emit,
    );
    text += turn.text;
    if (turn.finishReason === 'blocked' || turn.finishReason === 'cut_off') {
      return {
        text: text.trim(),
        toolCalls: results,
        rounds: round,
        truncated: false,
        finishReason: turn.finishReason,
      };
    }

    if (turn.toolCalls.length === 0) {
      return {
        text: text.trim(),
        toolCalls: results,
        rounds: round,
        truncated: false,
        finishReason: 'complete',
      };
    }

    // Gemini requires every call from this model turn before the matching
    // responses, so the history can replay the parallel call as one turn.
    inputItems.push(
      ...turn.toolCalls.map((call) => ({
        type: 'function_call',
        call_id: call.id,
        name: call.name,
        arguments: call.arguments,
        rawPart: call.rawPart,
      })),
    );
    const outputs: Array<{ call_id: string; output: string }> = [];
    for (const [index, call] of turn.toolCalls.entries()) {
      input.signal?.throwIfAborted();
      const tool = findTool(call.name);
      const args = parseToolArguments(call.arguments);

      let output: string;
      if (
        index >= MAX_TOOL_CALLS_PER_TURN ||
        executedCalls >= MAX_TOOL_CALLS_PER_REQUEST
      ) {
        output = JSON.stringify({ error: 'tool call limit reached' });
      } else if (call.name === 'next_question' && openQuestionId !== null) {
        output = JSON.stringify({
          error: `Question ${openQuestionId} is already open. Show it and wait for the student’s answer.`,
        });
      } else {
        executedCalls += 1;
        // Unknown tools are returned as results so the model can correct itself.
        output = tool
          ? await tool.run(args, toolContext)
          : JSON.stringify({ error: `There is no tool called ${call.name}.` });
        if (call.name === 'next_question' && tool) {
          const question = JSON.parse(output) as { id?: unknown };
          if (typeof question.id === 'string') openQuestionId = question.id;
        }
      }

      results.push({
        name: call.name,
        args,
        ok: !output.includes('"error"'),
        output,
      });
      emit({ type: 'tool', name: call.name });
      outputs.push({
        call_id: call.id,
        output,
      });
    }
    inputItems.push(
      ...outputs.map((output) => ({
        type: 'function_call_output',
        ...output,
      })),
    );
  }

  // Out of rounds. Say so plainly instead of returning a reply that quietly stops
  // mid-thought.
  const notice =
    'I stopped there because I went past the number of steps I take in one go. Try asking me one thing at a time.';
  emit({ type: 'delta', text: ` ${notice}` });
  return {
    text: `${text} ${notice}`.trim(),
    toolCalls: results,
    rounds: MAX_TOOL_ROUNDS,
    truncated: true,
    finishReason: 'round_limit',
  };
}
