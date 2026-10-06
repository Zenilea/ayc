import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import {
  contentStringValues,
  type ContentStringSources,
} from './content-string-values';
import type { Question, Stimulus } from './schema';

function findingForString(
  course: string,
  itemId: string,
  itemType: 'question' | 'stimulus',
  path: string,
  value: string,
): ContentQualityFinding | undefined {
  const hasEdgeWhitespace = value !== value.trim();
  const controls = [...new Set(value)].filter((character) =>
    CONTENT_QUALITY_THRESHOLDS.stringWhitespace.forbiddenControlCharacters.includes(
      character,
    ),
  );
  if (!hasEdgeWhitespace && controls.length === 0) return undefined;

  const reasons = [
    hasEdgeWhitespace ? 'leading or trailing whitespace' : undefined,
    controls.length > 0
      ? `forbidden controls ${controls.map((character) => JSON.stringify(character)).join(', ')}`
      : undefined,
  ].filter((reason) => reason !== undefined);
  return {
    rule: 'string-whitespace',
    course,
    ...(itemType === 'question'
      ? { questionId: itemId }
      : { stimulusIds: [itemId] }),
    message: `${itemType} field ${path} has ${reasons.join(' and ')}; trim the value and remove controls`,
  };
}

/** Require trimmed strings and reject tab, form-feed, and backspace characters. */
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
