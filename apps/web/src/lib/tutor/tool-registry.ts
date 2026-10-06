import { TOOLS } from './tools';
import type { ToolSpec } from './tool-types';

/** Responses API function tools; executors do not serialize. */
export function toolSchemas(): Array<{
  type: 'function';
  name: string;
  description: string;
  parameters: unknown;
}> {
  return TOOLS.map(({ name, description, parameters }) => ({
    type: 'function',
    name,
    description,
    parameters,
  }));
}

export function findTool(name: string): ToolSpec | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** Parses model arguments; malformed JSON becomes an empty object for tool validation. */
export function parseToolArguments(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
