import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { checkMcqFrameQuality } from './mcq-frame-rules';
import { contentWordTokens } from './linked-stem-quality-rules';
import type { Question, Stimulus } from './schema';

function normalize(text: string): string {
  return contentWordTokens(text).join(' ');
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
    .filter((sentence) => !REQUIRED_FICTIONAL_STUDY_DISCLOSURE.test(sentence))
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

// Decision 62 requires this Psychology practice disclosure; it is not template copy.
const REQUIRED_FICTIONAL_STUDY_DISCLOSURE =
  /^a practice summary of a fictional\b/;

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
    ...checkMcqFrameQuality(course, questions),
    ...stimulusFrameFindings(course, stimuli),
    ...acronymFindings(course, questions, stimuli),
  ];
}
