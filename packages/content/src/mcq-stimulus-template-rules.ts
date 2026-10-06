import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import {
  contentWordTokens,
  stripContextTokens,
} from './linked-stem-quality-rules';
import type { Question, Stimulus } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;

function normalize(text: string): string {
  return contentWordTokens(text).join(' ');
}

function optionSetFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const groups = new Map<string, Mcq[]>();
  const threshold = CONTENT_QUALITY_THRESHOLDS.identicalOptionSet;
  for (const question of questions) {
    if (question.kind !== 'mcq') continue;
    const options = [
      ...new Set(question.options.map((option) => normalize(option.text))),
    ].sort();
    if (
      options.filter(
        (option) => option.split(' ').length >= threshold.minimumOptionWords,
      ).length < threshold.minimumLongOptions
    )
      continue;
    const key = JSON.stringify(options);
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  return [...groups].flatMap(([set, items]) =>
    items.length >=
    CONTENT_QUALITY_THRESHOLDS.identicalOptionSet.minimumQuestions
      ? [
          {
            rule: 'identical-option-set' as const,
            course,
            questionId: items.map((item) => item.id).sort()[0],
            questionIds: items.map((item) => item.id).sort(),
            message: `normalized option set appears in ${items.length} MCQs: ${set}`,
          },
        ]
      : [],
  );
}

function rationaleFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  const matches = new Map<string, Set<string>>();
  for (const question of questions) {
    if (question.kind !== 'mcq') continue;
    const stimulus = stimulusById.get(question.stimulusId ?? '');
    const context = [
      question.stem,
      stimulus?.title ?? '',
      stimulus?.body ?? '',
    ];
    for (const option of question.options) {
      const stripped = stripContextTokens(option.rationale, context);
      if (
        stripped.length <
        CONTENT_QUALITY_THRESHOLDS.strippedRationale.minimumTokens
      )
        continue;
      const key = stripped.join(' ');
      matches.set(key, (matches.get(key) ?? new Set()).add(question.id));
    }
  }
  return [...matches].flatMap(([text, ids]) =>
    ids.size >= CONTENT_QUALITY_THRESHOLDS.strippedRationale.minimumQuestions
      ? [
          {
            rule: 'stripped-rationale' as const,
            course,
            questionId: [...ids].sort()[0],
            questionIds: [...ids].sort(),
            message: `context-stripped rationale appears in ${ids.size} MCQs: "${text}"`,
          },
        ]
      : [],
  );
}

function tableBodyRowCounts(body: string): number[] {
  const blocks = body.match(/(?:^\s*\|.*\|\s*\n?)+/gm) ?? [];
  return blocks.flatMap((block) => {
    const rows = block.split('\n').filter((line) => line.includes('|'));
    const dataRows = rows.filter((line) => !/^\s*\|\s*:?-{3,}/.test(line));
    return dataRows.length > 1 ? [dataRows.length - 1] : [];
  });
}

function proseSentences(body: string): string[] {
  return body
    .replace(/\|[^\n]*\|/g, ' ')
    .replace(/\$\$?[\s\S]*?\$\$?/g, ' ')
    .split(/[.!?\n]+/u)
    .map(normalize)
    .filter(
      (sentence) => !/^a practice summary of a fictional\b/.test(sentence),
    )
    .filter(Boolean);
}

function stimulusFrameFindings(
  course: string,
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const threshold = CONTENT_QUALITY_THRESHOLDS.stimulusFrame;
  const tokenCounts = new Map<string, number>();
  for (const stimulus of stimuli) {
    const sentenceTokens = new Set(
      proseSentences(stimulus.body).flatMap((text) => text.split(' ')),
    );
    for (const token of sentenceTokens)
      tokenCounts.set(token, (tokenCounts.get(token) ?? 0) + 1);
  }
  const minimum = Math.ceil(stimuli.length * threshold.minimumTokenShare);
  const common = new Set(
    [...tokenCounts]
      .filter(([, count]) => count >= minimum)
      .map(([token]) => token),
  );
  const skeletonGroups = new Map<string, Set<string>>();
  for (const stimulus of stimuli) {
    for (const sentence of proseSentences(stimulus.body)) {
      const skeleton = sentence
        .split(' ')
        .filter((token) => common.has(token))
        .join(' ');
      if (skeleton.split(' ').length < threshold.minimumSkeletonTokens)
        continue;
      skeletonGroups.set(
        skeleton,
        (skeletonGroups.get(skeleton) ?? new Set()).add(stimulus.id),
      );
    }
  }
  const findings: ContentQualityFinding[] = [...skeletonGroups].flatMap(
    ([skeleton, ids]) =>
      ids.size >= threshold.minimumStimuli
        ? [
            {
              rule: 'stimulus-frame' as const,
              course,
              stimulusIds: [...ids].sort(),
              message: `common-token sentence skeleton appears in ${ids.size}/${stimuli.length} stimuli: "${skeleton}"`,
            },
          ]
        : [],
  );
  // The review's independent-replicate template varies the sample noun and condition.
  const summaryStimuli = stimuli.filter((stimulus) =>
    proseSentences(stimulus.body).some((sentence) => {
      const words = sentence.replace(/\bmeans\b/g, 'mean').split(' ');
      return (
        words.includes('five') &&
        words.includes('mean') &&
        words.includes('sd') &&
        !words.includes('separate') &&
        words.some((word) => REPLICATE_WORDS.has(word)) &&
        common.has('five') &&
        common.has('mean') &&
        common.has('sd')
      );
    }),
  );
  if (summaryStimuli.length >= threshold.minimumStimuli) {
    findings.push({
      rule: 'stimulus-frame',
      course,
      stimulusIds: summaryStimuli.map((stimulus) => stimulus.id).sort(),
      message:
        `five-sample mean and SD summary frame appears in ` +
        `${summaryStimuli.length}/${stimuli.length} stimuli`,
    });
  }
  const tableCounts = new Map<
    number,
    { count: number; stimulusIds: Set<string> }
  >();
  let totalTables = 0;
  for (const stimulus of stimuli) {
    for (const count of tableBodyRowCounts(stimulus.body)) {
      totalTables++;
      const match = tableCounts.get(count) ?? {
        count: 0,
        stimulusIds: new Set<string>(),
      };
      match.count++;
      match.stimulusIds.add(stimulus.id);
      tableCounts.set(count, match);
    }
  }
  for (const [rowCount, match] of tableCounts) {
    if (
      match.count < threshold.minimumTableCount ||
      match.count / Math.max(1, totalTables) <= threshold.maximumTableShare
    )
      continue;
    findings.push({
      rule: 'stimulus-frame',
      course,
      stimulusIds: [...match.stimulusIds].sort(),
      message: `${match.count}/${totalTables} tables have ${rowCount} body rows`,
    });
  }
  return findings;
}

const BIOLOGY_ACRONYMS =
  /\b(?:dna|rna|mrna|trna|rrna|atp|adp|nadh|nadph|fadh2|pcr|co2|o2)\b/g;
const REPLICATE_WORDS = new Set([
  'independent',
  'independently',
  'culture',
  'cultures',
  'reaction',
  'reactions',
  'tube',
  'tubes',
  'sample',
  'samples',
  'preparations',
  'batches',
  'seedlings',
  'groups',
]);

function acronymFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    const texts =
      question.kind === 'mcq'
        ? [
            question.stem,
            ...question.options.flatMap((option) => [
              option.text,
              option.rationale,
            ]),
          ]
        : [
            question.stem,
            ...question.rubric.flatMap((row) => [
              row.criterion,
              ...(row.scoringNotes?.acceptable ?? []),
              ...(row.scoringNotes?.unacceptable ?? []),
            ]),
          ];
    if (texts.some((text) => BIOLOGY_ACRONYMS.test(text)))
      findings.push({
        rule: 'acronym-case',
        course,
        questionId: question.id,
        message: 'use standard capitalization for a biological acronym',
      });
    BIOLOGY_ACRONYMS.lastIndex = 0;
  }
  for (const stimulus of stimuli)
    if (BIOLOGY_ACRONYMS.test(`${stimulus.title} ${stimulus.body}`)) {
      findings.push({
        rule: 'acronym-case',
        course,
        stimulusIds: [stimulus.id],
        message: 'use standard capitalization for a biological acronym',
      });
      BIOLOGY_ACRONYMS.lastIndex = 0;
    }
  return findings;
}

export function checkMcqStimulusTemplateQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return [
    ...optionSetFindings(course, questions),
    ...rationaleFindings(course, questions, stimuli),
    ...stimulusFrameFindings(course, stimuli),
    ...acronymFindings(course, questions, stimuli),
  ];
}
