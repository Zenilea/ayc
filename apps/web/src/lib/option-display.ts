type KeyedOption = { key: string };

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The student-facing letter is the option's position in the current display order. */
export function displayedOptionLetter(
  options: readonly KeyedOption[],
  storedKey: string,
): string {
  const index = options.findIndex((option) => option.key === storedKey);
  return index < 0 ? storedKey : (LETTERS[index] ?? storedKey);
}

/** Rewrites explicit option references in feedback without touching ordinary prose. */
export function translateOptionReferences(
  text: string,
  options: readonly KeyedOption[],
): string {
  return text.replace(
    /\b(answer(?:\s+is)?|correct answer|option|choice|you chose|you selected)(\s*:\s*|\s+)([A-Z])\b/gi,
    (_reference, phrase: string, separator: string, key: string) =>
      `${phrase}${separator}${displayedOptionLetter(options, key.toUpperCase())}`,
  );
}
