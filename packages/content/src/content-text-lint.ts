function outsideMath(text: string): string {
  return text.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ');
}

/** Find HTML elements that markdown rendering would escape. */
export function findHtmlTagsOutsideMath(text: string): string[] {
  return [
    ...outsideMath(text).matchAll(/<\/?[a-z][a-z\d:-]*(?:\s[^<>]*?)?\s*\/?>/gi),
  ].map((match) => match[0]);
}

const unsupportedFigureClaims =
  /\b(?:is\s+shown|shown\s+below|the\s+figure|the\s+graph\s+below|pictured)\b/gi;

/** Find claims that rely on a figure, which the app cannot display. */
export function findUnsupportedFigureClaims(text: string): string[] {
  return [...outsideMath(text).matchAll(unsupportedFigureClaims)].map(
    (match) => match[0],
  );
}
