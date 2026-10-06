import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import type { Question } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;
const CAUSAL_KEY_TOKENS = new Set([
  'can',
  'support',
  'breaks',
  'increase',
  'increases',
  'until',
  'limits',
  'limiting',
  'capacity',
  'saturation',
  'uses',
  'build',
  'permit',
  'raise',
  'another',
  'resource',
  'component',
]);

function intentClass(stem: string, key: string): string | undefined {
  // The frame helper slots changing topic nouns; this groups the repeated
  // plateau question and causal key pattern across different Biology topics.
  const stemTokens = new Set(stem.split(' '));
  const directionalChange = ['rose', 'increased', 'increases', 'rising'].some(
    (token) => stemTokens.has(token),
  );
  const plateauFrame =
    [
      'plateau',
      'maximum',
      'approached',
      'approach',
      'leveling',
      'leveled',
      'level',
    ].some((token) => stemTokens.has(token)) ||
    (stemTokens.has('changed') && stemTokens.has('little')) ||
    (directionalChange &&
      (stemTokens.has('then') ||
        (stemTokens.has('changed') && stemTokens.has('but'))));
  const explanationFrame =
    /\b(?:explanation|explains|explain|fits|consistent|process|property|accounts|consequence|role|action)\b/u.test(
      stem,
    );
  const causalKey = key
    .split(' ')
    .some((token) => CAUSAL_KEY_TOKENS.has(token));
  if (plateauFrame && explanationFrame && causalKey) {
    return 'plateau-response with a mechanistic explanation';
  }
  return undefined;
}

/** Find a recurring question purpose inside more stimulus sets than allowed. */
export function checkSlotIntentQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const linked = questions.filter(
    (question): question is Mcq =>
      question.kind === 'mcq' && typeof question.stimulusId === 'string',
  );
  const keyedQuestions = linked.flatMap((question) => {
    const key = question.options.find(
      (option) => option.key === question.answer,
    );
    const stimulusId = question.stimulusId;
    if (!key || !stimulusId) return [];
    return [
      {
        id: question.id,
        stem: question.stem,
        key: key.text,
        stimulusId,
      },
    ];
  });
  const setTexts = (field: 'stem' | 'key'): string[] => {
    const byStimulus = new Map<string, string[]>();
    for (const question of keyedQuestions) {
      byStimulus.set(question.stimulusId, [
        ...(byStimulus.get(question.stimulusId) ?? []),
        question[field],
      ]);
    }
    return [...byStimulus.values()].map((texts) => texts.join(' '));
  };
  const frameThreshold =
    CONTENT_QUALITY_THRESHOLDS.slotIntent.minimumFrameTokens;
  const stemSkeletons = new Map(
    frameSkeletons(
      keyedQuestions.map(({ id, stem }) => ({ id, text: stem })),
      setTexts('stem'),
    ).map((document) => [document.id, skeletonKey(document.skeleton)]),
  );
  const keySkeletons = new Map(
    frameSkeletons(
      keyedQuestions.map(({ id, key }) => ({ id, text: key })),
      setTexts('key'),
    ).map((document) => [document.id, skeletonKey(document.skeleton)]),
  );
  const intents = new Map<string, Map<string, Set<string>>>();
  for (const document of keyedQuestions) {
    const stem = stemSkeletons.get(document.id);
    const key = keySkeletons.get(document.id);
    if (stem === undefined || key === undefined) continue;
    if (
      stem.split(' ').filter((token) => token !== '_').length <
        frameThreshold ||
      key.split(' ').filter((token) => token !== '_').length < frameThreshold
    )
      continue;
    const intent = intentClass(stem, key);
    if (!intent) continue;
    const sets = intents.get(intent) ?? new Map<string, Set<string>>();
    const ids = sets.get(document.stimulusId) ?? new Set<string>();
    ids.add(document.id);
    sets.set(document.stimulusId, ids);
    intents.set(intent, sets);
  }

  const limit = CONTENT_QUALITY_THRESHOLDS.slotIntent.maximumStimulusSets;
  return [...intents]
    .filter(([, sets]) => sets.size > limit)
    .map(([intent, sets]) => {
      const ids = [...sets.values()]
        .flatMap((questionsInSet) => [...questionsInSet])
        .sort();
      const stimulusIds = [...sets.keys()].sort();
      return {
        rule: 'slot-intent' as const,
        course,
        questionId: ids[0],
        questionIds: ids,
        stimulusIds,
        message:
          `same stem-and-key intent appears in ${stimulusIds.length} stimulus sets ` +
          `(limit ${limit}): ${intent}`,
      };
    });
}
