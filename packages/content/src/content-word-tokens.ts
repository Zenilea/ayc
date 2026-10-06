/** Shared tokenizer for content rules that compare stems and explanations. */
export function contentWordTokens(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/\d+/gu, ' # ')
      .match(/#|\p{L}+/gu) ?? []
  );
}
