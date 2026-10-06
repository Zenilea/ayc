/** Return math and control-character problems found in a content string. */
export function findMathProblems(
  text: string,
  options: { allowLineFeeds?: boolean } = {},
): string[] {
  const problems: string[] = [];
  for (const match of text.matchAll(/\$([^$]*)\$/g)) {
    const segment = match[0];
    const math = match[1] ?? '';
    if (/\\\\[a-zA-Z]/.test(math)) {
      problems.push(`over-escaped command in ${segment}`);
    }
    if (/[′″]/.test(math)) {
      problems.push(`Unicode prime in ${segment}`);
    }
  }
  for (const match of text.matchAll(/\p{Cc}/gu)) {
    if (match[0] === '\n' && options.allowLineFeeds) continue;
    const code = match[0]
      .codePointAt(0)!
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
    problems.push(`control character U+${code} at index ${match.index}`);
  }
  return problems;
}
