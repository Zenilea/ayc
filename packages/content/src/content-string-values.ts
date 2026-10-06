export type ContentStringValue = {
  itemId: string;
  itemType: 'question' | 'stimulus';
  path: string;
  value: string;
};

export type ContentStringSources = {
  questions: unknown[];
  stimuli: unknown[];
};

type ContentDocument = {
  itemId: string;
  itemType: ContentStringValue['itemType'];
  value: unknown;
};

function documentId(value: unknown, fallback: string): string {
  if (
    value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'string'
  ) {
    return value.id;
  }
  return fallback;
}

function collectValues(
  value: unknown,
  itemId: string,
  itemType: ContentStringValue['itemType'],
  path: string,
  collected: ContentStringValue[],
): void {
  if (typeof value === 'string') {
    collected.push({ itemId, itemType, path, value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      collectValues(entry, itemId, itemType, `${path}[${index}]`, collected),
    );
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      collectValues(
        entry,
        itemId,
        itemType,
        path ? `${path}.${key}` : key,
        collected,
      );
    }
  }
}

/** Visit every string field in raw question and stimulus file values. */
export function contentStringValues(
  questions: unknown[],
  stimuli: unknown[],
): ContentStringValue[] {
  const documents: ContentDocument[] = [
    ...questions.map((question, index) => ({
      itemId: documentId(question, `question[${index}]`),
      itemType: 'question' as const,
      value: question,
    })),
    ...stimuli.map((stimulus, index) => ({
      itemId: documentId(stimulus, `stimulus[${index}]`),
      itemType: 'stimulus' as const,
      value: stimulus,
    })),
  ];
  const collected: ContentStringValue[] = [];
  for (const document of documents) {
    collectValues(
      document.value,
      document.itemId,
      document.itemType,
      '',
      collected,
    );
  }
  return collected;
}
