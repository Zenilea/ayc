import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';

export type FrameDocument = { id: string; text: string };

export type FrameDocumentResult = FrameDocument & { skeleton: string[] };

/** Build skeletons from course-wide document frequency for one field kind. */
export function frameSkeletons<T extends FrameDocument>(
  documents: T[],
  frequencyTexts = documents.map((document) => document.text),
): (T & { skeleton: string[] })[] {
  const tokenDocuments = new Map<string, number>();
  const tokenized = documents.map((document) =>
    contentWordTokens(document.text),
  );
  for (const text of frequencyTexts) {
    const tokens = contentWordTokens(text);
    for (const token of new Set(tokens)) {
      tokenDocuments.set(token, (tokenDocuments.get(token) ?? 0) + 1);
    }
  }

  const minimumShare =
    CONTENT_QUALITY_THRESHOLDS.frameSkeleton.minimumDocumentShare;
  const minimumDocuments =
    CONTENT_QUALITY_THRESHOLDS.frameSkeleton.minimumDocuments;
  const frameTokens = new Set(
    [...tokenDocuments]
      .filter(
        ([, count]) =>
          count >= minimumDocuments &&
          count / Math.max(1, frequencyTexts.length) >= minimumShare,
      )
      .map(([token]) => token),
  );

  return documents.map((document, index) => ({
    ...document,
    skeleton: slotTokens(tokenized[index]!, frameTokens),
  }));
}

function slotTokens(tokens: string[], frameTokens: Set<string>): string[] {
  const skeleton: string[] = [];
  for (const token of tokens) {
    const next = token !== '#' && frameTokens.has(token) ? token : '_';
    if (next !== '_' || skeleton.at(-1) !== '_') skeleton.push(next);
  }
  return skeleton;
}

export function skeletonKey(tokens: string[]): string {
  return tokens.join(' ');
}
