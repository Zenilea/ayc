/**
 * Pure vocabulary-recall items ask the student to name a term, e.g.
 * "What is that sequence called?". They test memorized labels rather than
 * applying a concept, so mock exams use them only when nothing else fits.
 */
const RECALL_CLOSINGS = [
  // "What is that sequence called?", "... is known as ...?"
  /\b(?:is|are|was|were)\b[^.?]*\b(?:called|known as|termed)\b[^.?]*\?$/i,
  // "Which term describes ...?", "What term names ...?"
  /^(?:which|what)\s+(?:term|word|name)\b(?![^?]*\bbest\b)/i,
  // "What is the name for ...?"
  /^what\s+is\s+the\s+name\s+(?:for|of)\b/i,
  // "Which concept is defined as ...?"
  /^(?:which|what)\b[^.?]*\bis\s+defined\s+as\b/i,
  // "What does the abbreviation ATP refer to?", "... refers to?"
  /^(?:which|what)\b[^.?]*\brefers?\s+to\?$/i,
];

function closingSentence(stem: string): string {
  const sentences = stem.trim().split(/(?<=[.?!])\s+/);
  return sentences[sentences.length - 1] ?? '';
}

export function isRecallStem(stem: string): boolean {
  const closing = closingSentence(stem);
  return RECALL_CLOSINGS.some((pattern) => pattern.test(closing));
}
