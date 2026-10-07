import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import { jaccard, mcqs } from './mcq-shared';
import type { Question, Stimulus } from './schema';

type IntentDocument = {
  id: string;
  stimulusId: string;
  stem: string;
  options: string[];
  stimulus: string;
};

type UnlinkedDocument = {
  id: string;
  topicId: string;
  stemTokens: Set<string>;
  slipConcepts: Set<string>;
};

type IntentSignature = {
  id: string;
  stimulusId: string;
  frame: string;
  tokens: Set<string>;
  answerType: 'scalar' | 'graph' | 'prose';
};

const frameStopWords = new Set([
  'a',
  'an',
  'and',
  'are',
  'at',
  'be',
  'been',
  'being',
  'by',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'in',
  'is',
  'it',
  'its',
  'of',
  'on',
  'the',
  'that',
  'to',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'with',
]);

const valueOptionPattern = new RegExp(
  [
    String.raw`^\s*\$?[-+]?\d[\d,.]*(?:\.\d+)?`,
    String.raw`(?:\s*(?:\\times|×)\s*10\^?\{?[-+]?\d+\}?)?`,
    String.raw`(?:\\,)?(?:\\text\{[^}]+\}|[a-zA-Z%°]+)?\$?\s*$`,
  ].join(''),
  'u',
);
const graphOptionPattern =
  /\b(?:against|versus|vs\.?|as a function of|straight line|horizontal line|curve)\b/iu;

function linkedIntentDocuments(
  questions: Question[],
  stimuli: Stimulus[],
): IntentDocument[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  return mcqs(questions).flatMap((question) => {
    if (!question.stimulusId) return [];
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

function unlinkedDocuments(questions: Question[]): UnlinkedDocument[] {
  return mcqs(questions)
    .filter((question) => !question.stimulusId)
    .map((question) => {
      const normalized = question.stem
        .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/gu, ' ')
        .replace(/\d+(?:\.\d+)?/gu, ' ')
        .replace(/\b(?:find|choose|determine|identify)\b/giu, ' determine ')
        .replace(/\b(?:continuity|continuously|joins?)\b/giu, ' continuous ')
        .replace(/\b(?:value|k)\b/giu, ' value ');
      const stemTokens = new Set(
        contentWordTokens(normalized).filter(
          (token) =>
            token.length > 1 &&
            !frameStopWords.has(token) &&
            !['let', 'pieces', 'set'].includes(token),
        ),
      );
      if (stemTokens.has('continuous')) stemTokens.add('value');
      const distractors = question.options
        .filter((option) => option.key !== question.answer)
        .map((option) => option.rationale.toLowerCase());
      const slipConcepts = new Set<string>();
      const rationaleText = distractors.join(' ');
      if (
        /drop(?:s|ped)?|omit(?:s|ted)?|leav(?:e|es|ing) out/u.test(
          rationaleText,
        )
      )
        slipConcepts.add('omitted-term');
      if (/input|join|branch|function value|output/u.test(rationaleText))
        slipConcepts.add('input-output-confusion');
      if (/constant|term|expression/u.test(rationaleText))
        slipConcepts.add('expression-component');
      if (/limit|continu/u.test(rationaleText))
        slipConcepts.add('continuity-evaluation');
      return {
        id: question.id,
        topicId: question.topicId,
        stemTokens,
        slipConcepts,
      };
    });
}

function unlinkedTwinFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const docsById = new Map(
    unlinkedDocuments(questions).map((document) => [document.id, document]),
  );
  const questionById = new Map(
    mcqs(questions).map((question) => [question.id, question]),
  );
  const findings: ContentQualityFinding[] = [];
  const documents = [...docsById.values()];
  for (let left = 0; left < documents.length; left++) {
    const first = documents[left];
    if (!first) continue;
    for (let right = left + 1; right < documents.length; right++) {
      const second = documents[right];
      if (
        !second ||
        first.topicId !== second.topicId ||
        jaccard(first.stemTokens, second.stemTokens) < 0.8
      )
        continue;
      const sharedSlips = [...first.slipConcepts].filter((slip) =>
        second.slipConcepts.has(slip),
      );
      if (sharedSlips.length < 2) continue;
      const pair = [first, second];
      for (const document of pair) {
        const question = questionById.get(document.id);
        if (!question) continue;
        findings.push({
          rule: 'slot-intent',
          course,
          questionId: question.id,
          questionIds: pair.map((item) => item.id).sort(),
          message:
            `unlinked stems in topic ${first.topicId} have Jaccard ` +
            `${jaccard(first.stemTokens, second.stemTokens).toFixed(2)} and ` +
            `${sharedSlips.length} matching distractor-slip concepts`,
        });
      }
    }
  }
  return findings;
}

function maskedFrameTokens(document: IntentDocument): Set<string> {
  const context = new Set(contentWordTokens(document.stimulus));
  const masked = document.stem
    .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/gu, ' <slot> ')
    .replace(/[-+]?\d+(?:[.,]\d+)?(?:\s*(?:%|°|[a-zA-Z]+))?/gu, ' <slot> ')
    .replace(/[^\p{L}\s<>]/gu, ' ')
    .toLowerCase();
  return new Set(
    contentWordTokens(masked).filter(
      (token) =>
        token !== 'slot' && !frameStopWords.has(token) && !context.has(token),
    ),
  );
}

function responseType(options: string[]): IntentSignature['answerType'] {
  if (
    options.length > 0 &&
    options.every((option) => valueOptionPattern.test(option))
  ) {
    return 'scalar';
  }
  if (options.filter((option) => graphOptionPattern.test(option)).length >= 3) {
    return 'graph';
  }
  return 'prose';
}

function intentSignatures(documents: IntentDocument[]): IntentSignature[] {
  return documents.map((document) => {
    const tokens = maskedFrameTokens(document);
    return {
      id: document.id,
      stimulusId: document.stimulusId,
      frame: [...tokens].sort().join(' '),
      tokens,
      answerType: responseType(document.options),
    };
  });
}

function intentClusters(signatures: IntentSignature[]): IntentSignature[][] {
  const threshold =
    CONTENT_QUALITY_THRESHOLDS.slotIntent.minimumFrameSimilarity;
  const neighbors = new Map(
    signatures.map((signature) => [signature.id, new Set<string>()]),
  );
  for (let left = 0; left < signatures.length; left++) {
    const first = signatures[left];
    if (!first) continue;
    for (let right = left + 1; right < signatures.length; right++) {
      const second = signatures[right];
      if (
        !second ||
        first.answerType !== second.answerType ||
        jaccard(first.tokens, second.tokens) < threshold
      )
        continue;
      neighbors.get(first.id)?.add(second.id);
      neighbors.get(second.id)?.add(first.id);
    }
  }
  const signatureById = new Map(
    signatures.map((signature) => [signature.id, signature]),
  );
  const visited = new Set<string>();
  const clusters: IntentSignature[][] = [];
  for (const signature of signatures) {
    if (visited.has(signature.id)) continue;
    const ids: string[] = [];
    const pending = [signature.id];
    while (pending.length) {
      const id = pending.pop();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      ids.push(id);
      pending.push(...(neighbors.get(id) ?? []));
    }
    if (ids.length > 1) {
      clusters.push(
        ids.flatMap((id) => {
          const match = signatureById.get(id);
          return match ? [match] : [];
        }),
      );
    }
  }
  return clusters;
}

/** Find a recurring task frame and response type across stimulus sets. */
export function checkSlotIntentQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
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
    const sample = matches[0]!;
    findings.push({
      rule: 'slot-intent',
      course,
      questionId: questionIds[0],
      questionIds,
      stimulusIds,
      message:
        `similar task frames and ${sample.answerType} responses appear in ` +
        `${stimulusIds.length} stimulus sets (limit ${limit}); frame: ${sample.frame}`,
    });
  }
  return [...findings, ...unlinkedTwinFindings(course, questions)];
}
