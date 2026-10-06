import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import type { Question } from './schema';

type IntentDocument = {
  id: string;
  stimulusId: string;
  stem: string;
  key: string;
  options: string;
};

function linkedIntentDocuments(questions: Question[]): IntentDocument[] {
  return questions.flatMap((question) => {
    if (question.kind !== 'mcq' || !question.stimulusId) return [];
    const answer = question.options.find(
      (option) => option.key === question.answer,
    );
    if (!answer) return [];
    return [
      {
        id: question.id,
        stimulusId: question.stimulusId,
        stem: question.stem,
        key: answer.text,
        options: question.options
          .map((option) => option.text)
          .sort((left, right) => left.localeCompare(right))
          .join(' '),
      },
    ];
  });
}

function stimulusCorpora(
  documents: IntentDocument[],
  field: 'stem' | 'key' | 'options',
): string[] {
  const byStimulus = new Map<string, string[]>();
  for (const document of documents) {
    const values = byStimulus.get(document.stimulusId) ?? [];
    values.push(document[field]);
    byStimulus.set(document.stimulusId, values);
  }
  return [...byStimulus.values()].map((values) => values.join(' '));
}

function fieldSkeletons(
  documents: IntentDocument[],
  field: 'stem' | 'key' | 'options',
): Map<string, string> {
  const skeletons = frameSkeletons(
    documents.map(({ id, [field]: text }) => ({ id, text })),
    stimulusCorpora(documents, field),
  );
  return new Map(
    skeletons.map(({ id, skeleton }) => [id, skeletonKey(skeleton)]),
  );
}

function substantialFrame(frame: string): boolean {
  const count = frame.split(' ').filter((token) => token !== '_').length;
  return count >= CONTENT_QUALITY_THRESHOLDS.slotIntent.minimumFrameTokens;
}

type IntentSignature = {
  id: string;
  stimulusId: string;
  frames: [string, string, string];
};

function intentSignatures(documents: IntentDocument[]): IntentSignature[] {
  const skeletons = {
    stem: fieldSkeletons(documents, 'stem'),
    key: fieldSkeletons(documents, 'key'),
    options: fieldSkeletons(documents, 'options'),
  };
  const signatures: IntentSignature[] = [];
  for (const document of documents) {
    const stemFrame = skeletons.stem.get(document.id);
    const keyFrame = skeletons.key.get(document.id);
    const optionFrame = skeletons.options.get(document.id);
    if (
      !stemFrame ||
      !keyFrame ||
      !optionFrame ||
      !substantialFrame(stemFrame) ||
      !substantialFrame(keyFrame) ||
      !substantialFrame(optionFrame)
    )
      continue;
    signatures.push({
      id: document.id,
      stimulusId: document.stimulusId,
      frames: [stemFrame, keyFrame, optionFrame],
    });
  }
  return signatures;
}

function frameSimilarity(left: string, right: string): number {
  const leftTokens = new Set(left.split(' ').filter((token) => token !== '_'));
  const rightTokens = new Set(
    right.split(' ').filter((token) => token !== '_'),
  );
  const union = new Set([...leftTokens, ...rightTokens]);
  if (union.size === 0) return 0;
  let shared = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) shared++;
  return shared / union.size;
}

function sameIntent(left: IntentSignature, right: IntentSignature): boolean {
  const threshold =
    CONTENT_QUALITY_THRESHOLDS.slotIntent.minimumSkeletonSimilarity;
  const similarities = left.frames.map((frame, index) => {
    const other = right.frames[index];
    return other === undefined ? 0 : frameSimilarity(frame, other);
  });
  return (
    similarities.reduce((sum, similarity) => sum + similarity, 0) /
      similarities.length >=
    threshold
  );
}

function intentClusters(signatures: IntentSignature[]): IntentSignature[][] {
  const neighbors = new Map(
    signatures.map((signature) => [signature.id, new Set<string>()]),
  );
  const byId = new Map(
    signatures.map((signature) => [signature.id, signature]),
  );
  for (let left = 0; left < signatures.length; left++) {
    const leftSignature = signatures[left];
    if (!leftSignature) continue;
    for (let right = left + 1; right < signatures.length; right++) {
      const rightSignature = signatures[right];
      if (!rightSignature || !sameIntent(leftSignature, rightSignature))
        continue;
      neighbors.get(leftSignature.id)?.add(rightSignature.id);
      neighbors.get(rightSignature.id)?.add(leftSignature.id);
    }
  }
  return connectedGroups(neighbors, 2).flatMap((ids) => {
    const group = ids.flatMap((id) => {
      const signature = byId.get(id);
      return signature ? [signature] : [];
    });
    return group.length > 0 ? [group] : [];
  });
}

function connectedGroups(
  neighbors: Map<string, Set<string>>,
  minimumSize: number,
): string[][] {
  const visited = new Set<string>();
  const groups: string[][] = [];
  for (const seed of [...neighbors.keys()].sort()) {
    if (visited.has(seed)) continue;
    const group: string[] = [];
    const pending = [seed];
    while (pending.length > 0) {
      const id = pending.pop();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      group.push(id);
      pending.push(...(neighbors.get(id) ?? []));
    }
    if (group.length < minimumSize) continue;
    group.sort();
    groups.push(group);
  }
  return groups;
}

/** Find one stem, key, and option-set intent reused across many stimulus sets. */
export function checkSlotIntentQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const documents = linkedIntentDocuments(questions);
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
    const [stemFrame, keyFrame, optionFrame] = matches[0]?.frames ?? [];
    findings.push({
      rule: 'slot-intent',
      course,
      questionId: questionIds[0],
      questionIds,
      stimulusIds,
      message:
        `same stem, key, and option-set intent appears in ${stimulusIds.length} ` +
        `stimulus sets (limit ${limit}); sample frames: ${stemFrame} | ${keyFrame} | ${optionFrame}`,
    });
  }
  return findings;
}
