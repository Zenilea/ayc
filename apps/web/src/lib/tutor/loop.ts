import { findTool, parseToolArguments, toolSchemas, type ToolContext } from './tools';
import type { Event, ProviderTurn, TutorProvider } from './provider';

/**
 * Ceiling on tool round trips in one reply. Each round trip is a full model turn, so
 * an unbounded loop is both slow and expensive. Six is enough for a hint ladder and
 * a rubric walk-through; hitting it is reported rather than hidden.
 */
export const MAX_TOOL_ROUNDS = 6;

export type LoopInput = {
  provider: TutorProvider;
  system: string;
  /** Prior turns, oldest first. */
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  message: string;
  toolContext: ToolContext;
  onEvent?: (event: Event) => void;
};

export type LoopResult = {
  /** Everything the student saw this turn, across all rounds. */
  text: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown>; ok: boolean; output: string }>;
  rounds: number;
  /** Set when the loop stopped because it ran out of rounds. */
  truncated: boolean;
};

export async function runTutorLoop(input: LoopInput): Promise<LoopResult> {
  const emit = input.onEvent ?? (() => {});
  const schemas = toolSchemas();
  const results: LoopResult['toolCalls'] = [];
  let text = '';

  const inputItems: Array<Record<string, unknown>> = [
    ...input.history.map((turn) => ({ role: turn.role, content: turn.content })),
    { role: 'user', content: input.message },
  ];

  for (let round = 1; round <= MAX_TOOL_ROUNDS; round += 1) {
    const turn: ProviderTurn = await input.provider.stream(
      { system: input.system, input: inputItems, tools: schemas },
      emit,
    );
    text += turn.text;

    if (turn.toolCalls.length === 0) {
      return { text: text.trim(), toolCalls: results, rounds: round, truncated: false };
    }

    inputItems.push({ role: 'assistant', content: turn.text || '(calling tools)' });
    for (const call of turn.toolCalls) {
      const tool = findTool(call.name);
      const args = parseToolArguments(call.arguments);

      // An unknown tool is reported back to the model as a tool result rather than
      // thrown, so it can correct itself instead of the whole reply failing.
      const output = tool
        ? await tool.run(args, input.toolContext)
        : JSON.stringify({ error: `There is no tool called ${call.name}.` });

      results.push({ name: call.name, args, ok: !output.includes('"error"'), output });
      emit({ type: 'tool', name: call.name });
      inputItems.push({ type: 'function_call_output', call_id: call.id, name: call.name, output });
    }
  }

  // Out of rounds. Say so plainly instead of returning a reply that quietly stops
  // mid-thought.
  const notice = 'I stopped there because I went past the number of steps I take in one go. Try asking me one thing at a time.';
  emit({ type: 'delta', text: ` ${notice}` });
  return { text: `${text} ${notice}`.trim(), toolCalls: results, rounds: MAX_TOOL_ROUNDS, truncated: true };
}