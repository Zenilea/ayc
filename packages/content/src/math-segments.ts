import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';

const blankLinePattern = /^\n[ \t]*\r?\n/u;

export type MathTextSegment =
  | {
      kind: 'text';
      text: string;
      start: number;
    }
  | {
      kind: 'math';
      text: string;
      start: number;
      delimiter: '$' | '$$';
    };

export type SplitMathSegments = {
  segments: MathTextSegment[];
  unmatchedDelimiters: number[];
};

function isEscapedDollar(value: string, index: number): boolean {
  let backslashes = 0;
  for (
    let cursor = index - 1;
    cursor >= 0 && value[cursor] === '\\';
    cursor--
  ) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function closingDelimiter(
  value: string,
  start: number,
  delimiter: '$' | '$$',
): number {
  for (let index = start; index < value.length; index++) {
    if (delimiter === '$' && blankLinePattern.test(value.slice(index))) {
      return -1;
    }
    if (value[index] !== '$' || isEscapedDollar(value, index)) continue;
    if (delimiter === '$$') {
      if (value[index + 1] === '$') return index;
      continue;
    }
    if (value[index - 1] === '$' || value[index + 1] === '$') continue;
    return index;
  }
  return -1;
}

function isUnclosedCurrency(value: string, start: number): boolean {
  return CONTENT_QUALITY_THRESHOLDS.mathDelimiters.currencyAmountPattern.test(
    value.slice(start + 1),
  );
}

/** Split dollar math and report unclosed delimiters; Markdown joins paragraph lines before parsing. */
export function splitMathSegments(value: string): SplitMathSegments {
  const segments: MathTextSegment[] = [];
  const unmatchedDelimiters: number[] = [];
  let cursor = 0;
  let textStart = 0;

  while (cursor < value.length) {
    if (
      value[cursor] !== '$' ||
      isEscapedDollar(value, cursor) ||
      (value[cursor - 1] === '$' && !isEscapedDollar(value, cursor - 1))
    ) {
      cursor++;
      continue;
    }

    const delimiter: '$' | '$$' = value[cursor + 1] === '$' ? '$$' : '$';
    const delimiterLength = delimiter.length;
    const close = closingDelimiter(value, cursor + delimiterLength, delimiter);
    if (close < 0) {
      // After a math span, require literal currency signs to be escaped.
      if (
        delimiter === '$' &&
        segments.length === 0 &&
        isUnclosedCurrency(value, cursor)
      ) {
        cursor += delimiterLength;
        continue;
      }
      for (let index = 0; index < delimiterLength; index++) {
        unmatchedDelimiters.push(cursor + index);
      }
      cursor += delimiterLength;
      continue;
    }

    if (cursor > textStart) {
      segments.push({
        kind: 'text',
        text: value.slice(textStart, cursor),
        start: textStart,
      });
    }
    segments.push({
      kind: 'math',
      text: value.slice(cursor + delimiterLength, close),
      start: cursor,
      delimiter,
    });
    cursor = close + delimiterLength;
    textStart = cursor;
  }

  if (textStart < value.length) {
    segments.push({
      kind: 'text',
      text: value.slice(textStart),
      start: textStart,
    });
  }
  return { segments, unmatchedDelimiters };
}
