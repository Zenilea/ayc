/** Return each inline math segment containing an over-escaped command. */
export function findMathProblems(text: string): string[] {
  const problems: string[] = [];
  for (const match of text.matchAll(/\$([^$]*)\$/g)) {
    const segment = match[0];
    if (/\\\\[a-zA-Z]/.test(match[1] ?? '')) problems.push(segment);
  }
  return problems;
}
