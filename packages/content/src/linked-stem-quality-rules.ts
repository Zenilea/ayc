import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { ContentQualityFinding } from './content-quality-config';
import type { Question, Stimulus } from './schema';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import { contentWordTokens } from './content-word-tokens';

export { contentWordTokens } from './content-word-tokens';

type LinkedStem = {
  questionId: string;
  stimulusId: string;
  skeleton: string;
  frameSkeleton: string;
};

type StemIntent = 'design' | 'quantify' | 'interpret';

const QUANTIFY_STEM_INTENT = new RegExp(
  '\\b(?:' +
    [
      'calculate',
      'compute',
      'subtract\\w*',
      'difference',
      'differs',
      'differed',
      'differing',
      'how much',
      'how many',
      'net change',
      'shift',
      'change in',
      'change from',
    ].join('|') +
    ')\\b',
  'u',
);
const INTERPRET_STEM_INTENT = new RegExp(
  '\\b(?:' +
    [
      'confidence interval',
      'sd\\w*',
      'standard deviation',
      'spread',
      'variation',
      'interpret\\w*',
      'conclud\\w*',
      'inference',
      'infer\\w*',
      'justified',
      'support\\w*',
    ].join('|') +
    ')\\b',
  'u',
);
const SECONDARY_QUANTIFY_STEM_INTENT = new RegExp(
  '\\b(?:rise|fall|increase|decrease|fewer|more)\\b',
  'u',
);
const SECONDARY_INTERPRET_STEM_INTENT = new RegExp(
  '\\b(?:compare|separat\\w*|pattern|result)\\b',
  'u',
);

const DESIGN_STEM_INTENT = new RegExp(
  '\\b(?:' +
    [
      'assigned',
      'assignment',
      'manipulated',
      'varied',
      'changed',
      'factors?',
      'variables?',
      'conditions?',
      'groups?',
      'treatments?',
      'controls?',
      'vehicle',
      'independent variable',
      'conditions define',
      'conditions defines',
      'x-axis',
      'predictor',
      'intervention',
      'replication',
      'setup',
      'set by',
      'experimental design',
      'prediction',
      'include',
      'analysis',
      'comparison',
      'isolate',
    ].join('|') +
    ')\\b',
  'u',
);

function mcqs(questions: Question[]): Extract<Question, { kind: 'mcq' }>[] {
  return questions.filter((question) => question.kind === 'mcq');
}

function normalizeExactStem(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$\$?[\s\S]*?\$\$?/g, (match) => match.replace(/\$/g, ''))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripContextTokens(text: string, contexts: string[]): string[] {
  const contextTokens = new Set(contexts.flatMap(contentWordTokens));
  return contentWordTokens(text).filter((token) => !contextTokens.has(token));
}

function skeletonForStem(stem: string, stimulusBody: string): string {
  return stripContextTokens(stem, [stimulusBody]).join(' ');
}

function questionIds(stems: LinkedStem[]): string[] {
  return [...new Set(stems.map((item) => item.questionId))].sort();
}

function exactStemFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const groups = new Map<string, Set<string>>();
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    const stem = normalizeExactStem(question.stem);
    const ids = groups.get(stem) ?? new Set<string>();
    ids.add(question.id);
    groups.set(stem, ids);
  }
  return [...groups]
    .filter(
      ([, ids]) =>
        ids.size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumQuestions,
    )
    .map(([stem, ids]) => {
      const matchingIds = [...ids].sort();
      return {
        rule: 'repeated-linked-stem',
        course,
        questionId: matchingIds[0]!,
        questionIds: matchingIds,
        message: `normalized stimulus-linked stem appears in ${matchingIds.length} MCQs: "${stem}"`,
      };
    });
}

function eligibleLinkedStems(
  questions: Question[],
  stimuli: Stimulus[],
  courseSkeletons: Map<string, string>,
): LinkedStem[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  const result: LinkedStem[] = [];
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    const stimulus = stimulusById.get(question.stimulusId);
    if (!stimulus) continue;
    const skeleton = skeletonForStem(question.stem, stimulus.body);
    const frameSkeleton = courseSkeletons.get(question.id) ?? '';
    if (
      skeleton.split(' ').filter(Boolean).length <
      CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumSkeletonTokens
    ) {
      continue;
    }
    result.push({
      questionId: question.id,
      stimulusId: question.stimulusId,
      skeleton,
      frameSkeleton,
    });
  }
  return result;
}

function sharedSkeletonFindings(
  course: string,
  stems: LinkedStem[],
): ContentQualityFinding[] {
  const groups = new Map<string, LinkedStem[]>();
  for (const stem of stems) {
    groups.set(stem.skeleton, [...(groups.get(stem.skeleton) ?? []), stem]);
  }
  return [...groups]
    .filter(
      ([, items]) =>
        new Set(items.map((item) => item.questionId)).size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumQuestions,
    )
    .map(([skeleton, items]) => {
      const ids = questionIds(items);
      return {
        rule: 'repeated-linked-stem',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        stimulusIds: [...new Set(items.map((item) => item.stimulusId))].sort(),
        message: `stem skeleton appears in ${ids.length} linked MCQs: "${skeleton}"`,
      };
    });
}

function repeatedSequenceFindings(
  course: string,
  stems: LinkedStem[],
  field: 'skeleton' | 'frameSkeleton',
): ContentQualityFinding[] {
  const sets = new Map<string, LinkedStem[]>();
  for (const stem of stems) {
    sets.set(stem.stimulusId, [...(sets.get(stem.stimulusId) ?? []), stem]);
  }
  const sequences = new Map<string, LinkedStem[][]>();
  for (const set of sets.values()) {
    const orderedSet = [...set];
    const sequence = JSON.stringify(orderedSet.map((item) => item[field]));
    sequences.set(sequence, [...(sequences.get(sequence) ?? []), orderedSet]);
  }
  return [...sequences]
    .filter(
      ([, matchingSets]) =>
        matchingSets.length >=
        CONTENT_QUALITY_THRESHOLDS.repeatedStimulusSequence.minimumSets,
    )
    .map(([sequence, matchingSets]) => {
      const items = matchingSets.flat();
      const ids = questionIds(items);
      const stimulusIds = matchingSets.map((set) => set[0]!.stimulusId).sort();
      return {
        rule: 'repeated-stimulus-sequence',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        stimulusIds,
        message: `ordered stem skeleton sequence is shared by ${matchingSets.length} stimulus sets: ${sequence}`,
      };
    });
}

function stemIntent(stem: string): StemIntent | undefined {
  const text = stem.toLowerCase();
  if (QUANTIFY_STEM_INTENT.test(text)) return 'quantify';
  if (INTERPRET_STEM_INTENT.test(text)) return 'interpret';
  if (SECONDARY_QUANTIFY_STEM_INTENT.test(text)) return 'quantify';
  if (SECONDARY_INTERPRET_STEM_INTENT.test(text)) return 'interpret';
  if (DESIGN_STEM_INTENT.test(text)) return 'design';
  return undefined;
}

function repeatedIntentSequenceFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const sets = new Map<string, Extract<Question, { kind: 'mcq' }>[]>();
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    sets.set(question.stimulusId, [
      ...(sets.get(question.stimulusId) ?? []),
      question,
    ]);
  }
  const groups = new Map<string, Extract<Question, { kind: 'mcq' }>[][]>();
  for (const items of sets.values()) {
    const ordered = [...items].sort((left, right) =>
      left.id.localeCompare(right.id, undefined, { numeric: true }),
    );
    const roles: StemIntent[] = ['design', 'quantify', 'interpret'];
    const classified: Extract<Question, { kind: 'mcq' }>[] = [];
    let position = 0;
    for (const role of roles) {
      const nextIndex = ordered.findIndex(
        (question, index) =>
          index >= position && stemIntent(question.stem) === role,
      );
      if (nextIndex < 0) break;
      classified.push(ordered[nextIndex]!);
      position = nextIndex + 1;
    }
    if (classified.length !== roles.length) continue;
    const key = JSON.stringify(roles);
    groups.set(key, [...(groups.get(key) ?? []), classified]);
  }
  return [...groups].flatMap(([sequence, matchingSets]) => {
    if (
      matchingSets.length <
      CONTENT_QUALITY_THRESHOLDS.repeatedStimulusSequence.minimumSets
    )
      return [];
    const items = matchingSets.flat();
    const ids = [...new Set(items.map((item) => item.id))].sort();
    const stimulusIds = [...sets]
      .filter(([, set]) => set.some((item) => ids.includes(item.id)))
      .map(([id]) => id)
      .sort();
    return [
      {
        rule: 'repeated-stimulus-sequence' as const,
        course,
        questionId: ids[0],
        questionIds: ids,
        stimulusIds,
        message: `ordered stem intent skeleton sequence is shared by ${matchingSets.length} stimulus sets: ${sequence}`,
      },
    ];
  });
}

export function checkLinkedStemQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const skeletons = new Map(
    frameSkeletons(
      mcqs(questions).map((question) => ({
        id: question.id,
        text: question.stem,
      })),
    ).map((document) => [document.id, skeletonKey(document.skeleton)]),
  );
  const stems = eligibleLinkedStems(questions, stimuli, skeletons);
  const sequences = [
    ...repeatedSequenceFindings(course, stems, 'skeleton'),
    ...repeatedSequenceFindings(course, stems, 'frameSkeleton'),
    ...repeatedIntentSequenceFindings(course, questions),
  ];
  const uniqueSequences = new Map(
    sequences.map((finding) => [finding.stimulusIds?.join('|') ?? '', finding]),
  );
  return [
    ...exactStemFindings(course, questions),
    ...sharedSkeletonFindings(course, stems),
    ...uniqueSequences.values(),
  ];
}
