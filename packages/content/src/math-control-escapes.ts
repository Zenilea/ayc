const escapedPrefixes = new Map<string, string>([
  ['\n', 'n'],
  ['\t', 't'],
  ['\f', 'f'],
  ['\b', 'b'],
  ['\r', 'r'],
]);

const likelyCommands = new Set([
  'ne',
  'neq',
  'to',
  'frac',
  'beta',
  'theta',
  'tan',
  'times',
  'rho',
  'right',
]);

/** Recover TeX commands whose first letter became a JSON control escape. */
export function probableLostMathCommand(
  math: string,
  index: number,
): string | undefined {
  const character = math[index];
  if (!character) return undefined;
  const prefix = escapedPrefixes.get(character);
  if (!prefix) return undefined;
  const following = math.slice(index + 1).match(/^[A-Za-z]+/u)?.[0] ?? '';
  const command = `${prefix}${following}`;
  return likelyCommands.has(command) ? command : undefined;
}
