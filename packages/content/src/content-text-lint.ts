function outsideMath(text: string): string {
  return text.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ');
}

/** Find HTML elements that markdown rendering would escape. */
export function findHtmlTagsOutsideMath(text: string): string[] {
  return [
    ...outsideMath(text).matchAll(/<\/?[a-z][a-z\d:-]*(?:\s[^<>]*?)?\s*\/?>/gi),
  ].map((match) => match[0]);
}

const visualNoun = /\b(?:graph|figure|diagram|image|picture|plot|chart|map)\b/i;
const shownVisual = /\b(?:shown|pictured)\b/i;
const positionedVisual = new RegExp(
  [
    String.raw`\b(?:graph|figure|diagram|image|picture|plot|chart|map)\b` +
      String.raw`(?:\s+(?:is|was|are|were|shown|pictured))?\s+(?:below|above)\b`,
    String.raw`\b(?:below|above)\s+(?:the\s+)?(?:graph|figure|diagram|image|picture|plot|chart|map)\b`,
  ].join('|'),
  'i',
);
const explicitVisualReference =
  /\bshown\s+(?:below|above)\b|\b(?:in|see)\s+the\s+(?:figure|graph)\b/gi;
const mathAxisPosition =
  /\b(?:above|below)\s+(?:the\s+)?(?:time\s+)?(?:x[- ]|y[- ])?axis\b/i;

/** Find claims that rely on a figure, which the app cannot display. */
export function findUnsupportedFigureClaims(text: string): string[] {
  const sentences = outsideMath(text)
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const claims = new Set<string>();
  for (const sentence of sentences) {
    if (
      visualNoun.test(sentence) &&
      (shownVisual.test(sentence) ||
        (!mathAxisPosition.test(sentence) && positionedVisual.test(sentence)))
    ) {
      claims.add(sentence);
    }
    for (const match of sentence.matchAll(explicitVisualReference)) {
      claims.add(match[0]);
    }
  }
  return [...claims];
}
