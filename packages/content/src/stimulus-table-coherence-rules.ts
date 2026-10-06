import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { Stimulus } from './schema';

const ROW_LABEL_HEADER = /^(?:case|record|trial|measurement)s?$/iu;
const DESCRIPTION_HEADER =
  /\b(?:setup|interaction|description|observation|result)\b/iu;
const QUANTITY_WORDS = new Set([
  'time',
  'distance',
  'position',
  'displacement',
  'speed',
  'velocity',
  'acceleration',
  'mass',
  'force',
  'momentum',
  'energy',
  'work',
  'power',
  'torque',
  'angle',
  'period',
  'frequency',
  'current',
  'voltage',
  'resistance',
  'volume',
  'density',
  'temperature',
  'pressure',
  'height',
  'length',
  'area',
  'rate',
]);
const UNIT_HEADER = /\((?:m|kg|s|n|j|w|hz|m\/s|m\/s\^2|n\s*m)\)/iu;
const FORCE_STUDY_TERMS = /\b(?:force|friction|push|pushes|pushed)\b/iu;
const PHYSICAL_OBJECTS = [
  'block',
  'ball',
  'cart',
  'crate',
  'mass',
  'person',
  'spring',
];

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/u, '')
    .replace(/\|$/u, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isSeparator(line: string): boolean {
  const row = cells(line);
  return row.length > 0 && row.every((cell) => /^:?-{3,}:?$/u.test(cell));
}

function isQuantityHeader(cell: string): boolean {
  const words = cell.match(/[\p{L}]+/gu) ?? [];
  return (
    words.some((word) => QUANTITY_WORDS.has(word.toLowerCase())) ||
    UNIT_HEADER.test(cell)
  );
}

function markdownTables(body: string): string[][][] {
  const lines = body.split(/\r?\n/u);
  const tables: string[][][] = [];
  for (let index = 0; index < lines.length - 2; index++) {
    if (!lines[index]?.includes('|') || !isSeparator(lines[index + 1] ?? '')) {
      continue;
    }
    const rows = [cells(lines[index] ?? '')];
    let rowIndex = index + 2;
    while (lines[rowIndex]?.includes('|')) {
      rows.push(cells(lines[rowIndex] ?? ''));
      rowIndex++;
    }
    tables.push(rows);
    index = rowIndex - 1;
  }
  return tables;
}

function describesScenarios(rows: string[][]): boolean {
  const header = rows[0] ?? [];
  const minimumRows = CONTENT_QUALITY_THRESHOLDS.grabBagStimulus.minimumRows;
  if (rows.length - 1 < minimumRows) return false;
  if (!header.some((cell) => ROW_LABEL_HEADER.test(cell))) return false;
  if (!header.some((cell) => DESCRIPTION_HEADER.test(cell))) return false;
  if (header.some(isQuantityHeader)) return false;

  const minimumWords =
    CONTENT_QUALITY_THRESHOLDS.grabBagStimulus.minimumWordsPerDescription;
  const descriptions = rows
    .slice(1)
    .map((row) => (row[1] ?? '').match(/[\p{L}\p{N}]+/gu)?.length ?? 0);
  return (
    descriptions.length >= minimumRows &&
    descriptions.every((wordCount) => wordCount >= minimumWords)
  );
}

function isOneForceStudy(rows: string[][]): boolean {
  const descriptions = rows.slice(1).map((row) => row[1] ?? '');
  const sharedObject = PHYSICAL_OBJECTS.find((object) =>
    descriptions.every((text) =>
      new RegExp(`\\b${object}\\b`, 'iu').test(text),
    ),
  );
  return Boolean(
    sharedObject && descriptions.every((text) => FORCE_STUDY_TERMS.test(text)),
  );
}

/** Flag prose scenario catalogs presented as measurements without shared columns. */
export function checkStimulusTableCoherence(
  course: string,
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return stimuli.flatMap((stimulus) =>
    markdownTables(stimulus.body)
      .filter((rows) => describesScenarios(rows) && !isOneForceStudy(rows))
      .map(() => ({
        rule: 'grab-bag-stimulus' as const,
        course,
        stimulusIds: [stimulus.id],
        message:
          'table rows describe separate prose setups without a shared measured quantity column',
      })),
  );
}
