import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import type { Question, Stimulus } from './schema';

type IntentDocument = {
  id: string;
  stimulusId: string;
  stem: string;
  options: string[];
  stimulus: string;
};

type IntentSignature = {
  id: string;
  stimulusId: string;
  frame: string;
  answerType: string;
};

const valueOptionPattern = new RegExp(
  [
    String.raw`^\s*\$?[-+]?\d[\d,.]*(?:\.\d+)?`,
    String.raw`(?:\s*(?:\\times|×)\s*10\^?\{?[-+]?\d+\}?)?`,
    String.raw`(?:\\,)?(?:\\text\{[^}]+\}|[a-zA-Z%°]+)?\$?\s*$`,
  ].join(''),
  'u',
);
const frameStopWords = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'from',
  'have',
  'has',
  'had',
  'how',
  'in',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'it',
  'its',
  'not',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'of',
  'on',
  'the',
  'to',
  'with',
]);
const procedureActionStart = new RegExp(
  `^\\s*(?:${[
    'add',
    'adjust',
    'analyze',
    'assign',
    'compare',
    'count',
    'decrease',
    'expose',
    'increase',
    'keep',
    'measure',
    'observe',
    'randomly',
    'remove',
    'repeat',
    'replace',
    'return',
    'sample',
    'test',
    'use',
    'vary',
  ].join('|')})\\b`,
  'iu',
);

function linkedIntentDocuments(
  questions: Question[],
  stimuli: Stimulus[],
): IntentDocument[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  return questions.flatMap((question) => {
    if (question.kind !== 'mcq' || !question.stimulusId) return [];
    const stimulus = stimulusById.get(question.stimulusId);
    return [
      {
        id: question.id,
        stimulusId: question.stimulusId,
        stem: question.stem,
        options: question.options.map((option) => option.text),
        stimulus: stimulus ? `${stimulus.title}\n${stimulus.body}` : '',
      },
    ];
  });
}

function isTabular(stimulus: string): boolean {
  return (
    stimulus.split('\n').filter((line) => /^\s*\|.*\|\s*$/u.test(line))
      .length >= 3
  );
}

function hasScalarOptions(options: string[]): boolean {
  return (
    options.length >= 3 &&
    options.every((option) => valueOptionPattern.test(option))
  );
}

function hasGraphOptions(options: string[]): boolean {
  return (
    options.filter((option) =>
      /\b(?:against|versus|vs\.?|as a function of|straight line|horizontal line|curve)\b/iu.test(
        option,
      ),
    ).length >= 3
  );
}

function hasProcedureOptions(options: string[]): boolean {
  return (
    options.filter((option) => procedureActionStart.test(option)).length >= 3
  );
}

function asksForRecordedValue(stem: string): boolean {
  if (/\b(?:predict|predicted|prediction)\b/iu.test(stem)) return false;
  if (/\bslope\b/iu.test(stem)) return false;
  return (
    /\b(?:what|where|how much)\b.*\b(?:measured|recorded|plotted)\b/iu.test(
      stem,
    ) ||
    /\bwhere was\b/iu.test(stem) ||
    /\bhow much work\b.*\bover\b/iu.test(stem)
  );
}

function hasGraphSlopeOptions(document: IntentDocument): boolean {
  return (
    hasScalarOptions(document.options) &&
    /\bslope\b.*\bplotted against\b/iu.test(document.stem)
  );
}

function maskedStemTokens(stem: string, stimulus: string): string[] {
  const stimulusTerms = new Set(
    contentWordTokens(stimulus).filter((token) => !frameStopWords.has(token)),
  );
  const mathMasked = stem
    .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/gu, ' <value> ')
    .replace(/[-+]?\d+(?:[.,]\d+)?(?:\s*(?:%|°|[a-zA-Z]+))?/gu, ' <value> ')
    .replace(/[^\p{L}\s<>]/gu, ' ')
    .toLowerCase();
  return contentWordTokens(mathMasked).map((token) =>
    token === 'value' || stimulusTerms.has(token) ? '<slot>' : token,
  );
}

function normalizedFrame(document: IntentDocument): string {
  const tokens = maskedStemTokens(document.stem, document.stimulus);
  const meaningful = tokens.filter(
    (token) => token !== '<slot>' && !frameStopWords.has(token),
  );
  const stem = document.stem.toLowerCase();
  if (
    hasScalarOptions(document.options) &&
    asksForRecordedValue(stem) &&
    (isTabular(document.stimulus) ||
      /\b(?:plotted|graph|measurements?)\b/iu.test(document.stimulus))
  ) {
    return 'read one scalar value from a data display';
  }
  if (
    (hasGraphOptions(document.options) || hasGraphSlopeOptions(document)) &&
    /\b(?:graph|plotted|linear|straight line|slope)\b/iu.test(
      `${stem} ${document.stimulus}`,
    )
  ) {
    return 'select the graph shape or variable relationship';
  }
  if (
    hasProcedureOptions(document.options) &&
    /\b(?:follow[ -]?up|additional (?:treatment|measurement)|comparison)\b/iu.test(
      stem,
    ) &&
    /\btests?\b/iu.test(stem)
  ) {
    return 'select a follow-up procedure to test a claim';
  }
  return meaningful.join(' ');
}

function answerType(document: IntentDocument): string {
  if (hasGraphSlopeOptions(document)) {
    return 'graph relationship interpretation';
  }
  if (hasGraphOptions(document.options)) {
    return 'graph relationship interpretation';
  }
  if (hasScalarOptions(document.options)) return 'single scalar value';
  if (hasProcedureOptions(document.options)) return 'experimental procedure';
  return 'other option set';
}

function intentSignatures(documents: IntentDocument[]): IntentSignature[] {
  return documents.map((document) => ({
    id: document.id,
    stimulusId: document.stimulusId,
    frame: normalizedFrame(document),
    answerType: answerType(document),
  }));
}

function intentClusters(signatures: IntentSignature[]): IntentSignature[][] {
  const groups = new Map<string, IntentSignature[]>();
  for (const signature of signatures) {
    const key = `${signature.frame}\u0000${signature.answerType}`;
    const group = groups.get(key) ?? [];
    group.push(signature);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** Find a recurring task frame and response type across stimulus sets. */
export function checkSlotIntentQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[] = [],
): ContentQualityFinding[] {
  const documents = linkedIntentDocuments(questions, stimuli);
  const limit = CONTENT_QUALITY_THRESHOLDS.slotIntent.maximumStimulusSets;
  const findings: ContentQualityFinding[] = [];
  for (const matches of intentClusters(intentSignatures(documents))) {
    const sets = new Map<string, string[]>();
    for (const match of matches) {
      const ids = sets.get(match.stimulusId) ?? [];
      ids.push(match.id);
      sets.set(match.stimulusId, ids);
    }
    if (sets.size <= limit) continue;
    const questionIds = [...sets.values()].flat().sort();
    const stimulusIds = [...sets.keys()].sort();
    const sample = matches[0];
    findings.push({
      rule: 'slot-intent',
      course,
      questionId: questionIds[0],
      questionIds,
      stimulusIds,
      message:
        `same task frame and ${sample?.answerType ?? 'answer'} appears in ` +
        `${stimulusIds.length} stimulus sets (limit ${limit}); ` +
        `frame: ${sample?.frame ?? ''}`,
    });
  }
  return findings;
}
