import { splitMathSegments } from './math-segments';

/** Return math and control-character problems found in a content string. */
export function findMathProblems(
  text: string,
  options: { allowLineFeeds?: boolean } = {},
): string[] {
  const problems: string[] = [];
  for (const segment of splitMathSegments(text).segments) {
    if (segment.kind !== 'math') continue;
    const math = segment.text;
    const delimiters = segment.delimiter;
    const source = `${delimiters}${math}${delimiters}`;
    if (/\\\\[a-zA-Z]/.test(math)) {
      problems.push(`over-escaped command in ${source}`);
    }
    if (/[′″]/.test(math)) {
      problems.push(`Unicode prime in ${source}`);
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
