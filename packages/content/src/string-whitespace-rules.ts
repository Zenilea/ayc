import type { ContentQualityFinding } from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import { probableLostMathCommand } from './math-control-escapes';
import { splitMathSegments } from './math-segments';
import type { Question, Stimulus } from './schema';

function findingForString(
  course: string,
  itemId: string,
  itemType: 'question' | 'stimulus',
  path: string,
  value: string,
): ContentQualityFinding | undefined {
  const hasEdgeWhitespace = value !== value.trim();
  // A run of two or more spaces inside a value is the fingerprint of an inline
  // math segment that was deleted from the middle of a sentence. Only horizontal
  // whitespace counts: a blank line inside a stimulus body is intentional.
  const collapsedSpace = value.replace(/[ \t]{2,}/g, ' ');
  const hasInteriorRun = collapsedSpace !== value;
  const probableCommands = commandsAtControlCharacters(value);
  const controls = [...new Set(value)].filter(isForbiddenControl);
  if (!hasEdgeWhitespace && !hasInteriorRun && controls.length === 0)
    return undefined;

  const reasons = [
    hasEdgeWhitespace ? 'leading or trailing whitespace' : undefined,
    hasInteriorRun ? 'an interior run of two or more spaces' : undefined,
    controls.length > 0
      ? `forbidden controls ${controls
          .map((character) => controlDescription(character, probableCommands))
          .join(', ')}`
      : undefined,
  ].filter((reason) => reason !== undefined);
  return {
    rule: 'string-whitespace',
    course,
    ...(itemType === 'question'
      ? { questionId: itemId }
      : { stimulusIds: [itemId] }),
    message: `${itemType} field ${path} has ${reasons.join(' and ')}; trim the value, collapse interior spaces and remove controls`,
  };
}

function commandsAtControlCharacters(value: string): Map<string, Set<string>> {
  const commands = new Map<string, Set<string>>();
  for (const segment of splitMathSegments(value).segments) {
    if (segment.kind !== 'math') continue;
    for (let index = 0; index < segment.text.length; index++) {
      const character = segment.text[index];
      if (!character || !isForbiddenControl(character)) continue;
      const command = probableLostMathCommand(segment.text, index);
      if (!command) continue;
      const matches = commands.get(character) ?? new Set<string>();
      matches.add(command);
      commands.set(character, matches);
    }
  }
  return commands;
}

function controlDescription(
  character: string,
  probableCommands: Map<string, Set<string>>,
): string {
  const commands = [...(probableCommands.get(character) ?? [])];
  const context = commands.length
    ? `, possibly lost \\${commands.join(' or \\')}`
    : '';
  return `${JSON.stringify(character)}${context}`;
}

function isForbiddenControl(character: string): boolean {
  const code = character.charCodeAt(0);
  return code <= 0x1f && code !== 0x0a;
}

/** Require trimmed strings and reject control characters other than line breaks. */
export function checkStringWhitespaceQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
  sourceValues?: ContentStringSources,
): ContentQualityFinding[] {
  const entries = contentStringValues(
    sourceValues?.questions ?? questions,
    sourceValues?.stimuli ?? stimuli,
  );
  return entries.flatMap((entry) => {
    const finding = findingForString(
      course,
      entry.itemId,
      entry.itemType,
      entry.path,
      entry.value,
    );
    return finding ? [finding] : [];
  });
}
