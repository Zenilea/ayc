import type { Course, Question, Stimulus } from './schema';

export const CONTENT_QUALITY_THRESHOLDS = {
  stemTemplate: { minimumPoolSize: 20, maximumShare: 0.2 },
  keyPosition: { maximumShare: 0.4 },
  stimulusRepeatedWords: { minimumWords: 12 },
  stimulusShare: {
    biology: 0.3,
    psychology: 0.3,
    'physics-1': 0.25,
    'calculus-bc': 0.06,
  },
  uniformStimulusSets: { minimumSetCount: 5 },
  typedFrqDepth: { minimumPerType: 6 },
  reusedNoteClause: { minimumWords: 7, minimumQuestions: 3 },
} as const;

export type ContentQualityRule =
  | 'stem-template'
  | 'key-position'
  | 'copied-scoring-note'
  | 'reused-note-clause'
  | 'stimulus-repetition'
  | 'stimulus-share'
  | 'uniform-stimulus-set-size'
  | 'typed-frq-depth'
  | 'math-formatting'
  | 'ambiguous-integrand';

export type ContentQualityFinding = {
  rule: ContentQualityRule;
  course: string;
  questionId: string;
  questionIds?: string[];
  message: string;
};

type QualityInput = {
  course: Course;
  questions: Question[];
  stimuli: Stimulus[];
};

function mcqs(questions: Question[]): Extract<Question, { kind: 'mcq' }>[] {
  return questions.filter((question) => question.kind === 'mcq');
}

function normalizeStem(stem: string): string {
  return stem
    .replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function poolKey(course: string, question: Extract<Question, { kind: 'mcq' }>) {
  return course === 'calculus-bc'
    ? (question.calculator ?? 'missing')
    : 'course';
}

function stemTemplateFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const pools = new Map<string, ReturnType<typeof mcqs>>();
  for (const question of mcqs(questions)) {
    const key = poolKey(course, question);
    pools.set(key, [...(pools.get(key) ?? []), question]);
  }
  const findings: ContentQualityFinding[] = [];
  for (const [pool, items] of pools) {
    if (items.length < CONTENT_QUALITY_THRESHOLDS.stemTemplate.minimumPoolSize)
      continue;
    const groups = new Map<string, typeof items>();
    for (const question of items) {
      const key = normalizeStem(question.stem);
      groups.set(key, [...(groups.get(key) ?? []), question]);
    }
    for (const group of groups.values()) {
      const share = group.length / items.length;
      if (share <= CONTENT_QUALITY_THRESHOLDS.stemTemplate.maximumShare)
        continue;
      for (const question of group) {
        findings.push({
          rule: 'stem-template',
          course,
          questionId: question.id,
          message: `stem template occurs in ${group.length}/${items.length} MCQs (${pool} pool); diversify the stem`,
        });
      }
    }
  }
  return findings;
}

function keyPositionFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const pools = new Map<string, ReturnType<typeof mcqs>>();
  for (const question of mcqs(questions)) {
    const key = poolKey(course, question);
    pools.set(key, [...(pools.get(key) ?? []), question]);
  }
  const findings: ContentQualityFinding[] = [];
  for (const [pool, items] of pools) {
    const positions = new Map<number, typeof items>();
    for (const question of items) {
      const position = question.options.findIndex(
        (option) => option.key === question.answer,
      );
      positions.set(position, [...(positions.get(position) ?? []), question]);
    }
    for (const [position, group] of positions) {
      const share = group.length / items.length;
      if (share <= CONTENT_QUALITY_THRESHOLDS.keyPosition.maximumShare)
        continue;
      for (const question of group) {
        findings.push({
          rule: 'key-position',
          course,
          questionId: question.id,
          message: `answer is at option position ${position + 1} in ${group.length}/${items.length} MCQs (${pool} pool); rebalance key positions`,
        });
      }
    }
  }
  return findings;
}

function normalizeScoringText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$\$?[\s\S]*?\$\$?/g, (match) => match.replace(/\$/g, ''))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function copiedScoringNoteFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  for (const question of questions) {
    if (question.kind !== 'frq') continue;
    for (const [index, criterion] of question.rubric.entries()) {
      if (!criterion.scoringNotes) continue;
      const normalizedCriterion = normalizeScoringText(criterion.criterion);
      for (const note of [
        ...criterion.scoringNotes.acceptable,
        ...criterion.scoringNotes.unacceptable,
      ]) {
        const normalizedNote = normalizeScoringText(note);
        if (
          !normalizedCriterion ||
          !normalizedNote ||
          (!normalizedCriterion.includes(normalizedNote) &&
            !normalizedNote.includes(normalizedCriterion))
        )
          continue;
        findings.push({
          rule: 'copied-scoring-note',
          course,
          questionId: question.id,
          message: `rubric criterion ${index + 1} has a scoring note copied from the criterion; rewrite the note`,
        });
      }
    }
  }
  return findings;
}

function scoringNoteClauses(text: string): string[] {
  return text
    .split(/[.;:,]/)
    .map(normalizeScoringText)
    .filter(Boolean);
}

function reusedNoteClauseFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const questionsByClause = new Map<string, Set<string>>();
  for (const question of questions) {
    if (question.kind !== 'frq') continue;
    for (const criterion of question.rubric) {
      if (!criterion.scoringNotes) continue;
      const notes = [
        ...criterion.scoringNotes.acceptable,
        ...criterion.scoringNotes.unacceptable,
      ];
      for (const note of notes) {
        for (const clause of scoringNoteClauses(note)) {
          const wordCount = clause.split(' ').length;
          if (
            wordCount < CONTENT_QUALITY_THRESHOLDS.reusedNoteClause.minimumWords
          )
            continue;
          const questionIds = questionsByClause.get(clause) ?? new Set();
          questionIds.add(question.id);
          questionsByClause.set(clause, questionIds);
        }
      }
    }
  }

  return [...questionsByClause]
    .filter(
      ([, questionIds]) =>
        questionIds.size >=
        CONTENT_QUALITY_THRESHOLDS.reusedNoteClause.minimumQuestions,
    )
    .map(([clause, questionIds]) => {
      const ids = [...questionIds].sort();
      return {
        rule: 'reused-note-clause',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        message: `note clause is reused across ${ids.length} questions: "${clause}"`,
      };
    });
}

function wordTokens(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function sharesLongRun(stem: string, body: string): boolean {
  const words = wordTokens(stem);
  const bodyWords = wordTokens(body);
  const size = CONTENT_QUALITY_THRESHOLDS.stimulusRepeatedWords.minimumWords;
  const bodyRuns = new Set<string>();
  for (let index = 0; index <= bodyWords.length - size; index++) {
    bodyRuns.add(bodyWords.slice(index, index + size).join(' '));
  }
  for (let index = 0; index <= words.length - size; index++) {
    if (bodyRuns.has(words.slice(index, index + size).join(' '))) return true;
  }
  return false;
}

function stimulusFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = [];
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  for (const question of mcqs(questions)) {
    const stimulus = question.stimulusId
      ? stimulusById.get(question.stimulusId)
      : undefined;
    if (stimulus && sharesLongRun(question.stem, stimulus.body)) {
      findings.push({
        rule: 'stimulus-repetition',
        course,
        questionId: question.id,
        message: `stem repeats at least ${CONTENT_QUALITY_THRESHOLDS.stimulusRepeatedWords.minimumWords} consecutive words from stimulus ${stimulus.id}; write a distinct question`,
      });
    }
  }

  const items = mcqs(questions);
  const target =
    CONTENT_QUALITY_THRESHOLDS.stimulusShare[
      course as keyof typeof CONTENT_QUALITY_THRESHOLDS.stimulusShare
    ];
  if (target !== undefined && items.length > 0) {
    const linked = items.filter((question) => question.stimulusId).length;
    if (linked / items.length < target) {
      findings.push({
        rule: 'stimulus-share',
        course,
        questionId:
          items.find((question) => !question.stimulusId)?.id ?? items[0]!.id,
        message: `only ${linked}/${items.length} MCQs use stimuli; reach the ${(target * 100).toFixed(0)}% course target`,
      });
    }
  }

  const sizes = new Map<string, number>();
  for (const question of mcqs(questions)) {
    if (question.stimulusId)
      sizes.set(question.stimulusId, (sizes.get(question.stimulusId) ?? 0) + 1);
  }
  const setSizes = [...sizes.values()].filter((size) => size >= 2);
  const multiItemStimulusId = [...sizes].find(([, size]) => size >= 2)?.[0];
  if (
    setSizes.length >=
      CONTENT_QUALITY_THRESHOLDS.uniformStimulusSets.minimumSetCount &&
    new Set(setSizes).size === 1
  ) {
    findings.push({
      rule: 'uniform-stimulus-set-size',
      course,
      questionId: mcqs(questions).find(
        (question) => question.stimulusId === multiItemStimulusId,
      )!.id,
      message: `all ${setSizes.length} multi-item stimulus sets contain ${setSizes[0]} MCQs; vary set sizes`,
    });
  }
  return findings;
}

function typedFrqFindings(input: QualityInput): ContentQualityFinding[] {
  const requiredTypes = new Set(
    input.course.mockExam.sectionII.parts.flatMap((part) =>
      part.kind === 'free-response'
        ? part.slots.map((slot) => slot.frqType)
        : [],
    ),
  );
  const findings: ContentQualityFinding[] = [];
  for (const frqType of requiredTypes) {
    const typed = input.questions.filter(
      (question) => question.kind === 'frq' && question.frqType === frqType,
    );
    if (typed.length >= CONTENT_QUALITY_THRESHOLDS.typedFrqDepth.minimumPerType)
      continue;
    findings.push({
      rule: 'typed-frq-depth',
      course: input.course.slug,
      questionId: typed[0]?.id ?? `${input.course.slug}-${frqType}`,
      message: `${frqType} has ${typed.length} items; add at least ${CONTENT_QUALITY_THRESHOLDS.typedFrqDepth.minimumPerType}`,
    });
  }
  return findings;
}

const mathOutside = (text: string) =>
  text.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ');
const unicodeMathSymbols = /[∫∑√∞≤≥≠\u2070-\u209F\u1D2C-\u1D6A]/u;

function mathFormattingFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  if (course !== 'calculus-bc' && course !== 'physics-1') return [];
  const findings: ContentQualityFinding[] = [];
  for (const question of mcqs(questions)) {
    const fields = [
      question.stem,
      ...question.options.flatMap((option) => [option.text, option.rationale]),
    ];
    if (
      fields.some((text) => {
        const outside = mathOutside(text);
        return (
          unicodeMathSymbols.test(outside) ||
          /[\p{L}\p{N}_]\s*\^\s*[\p{L}\p{N}_]/u.test(outside)
        );
      })
    ) {
      findings.push({
        rule: 'math-formatting',
        course,
        questionId: question.id,
        message:
          'move math symbols, superscripts and powers into $...$ math markup',
      });
    }
  }
  return findings;
}

function topLevelTermCount(expression: string): number {
  let depth = 0;
  let terms = 1;
  for (const character of expression) {
    if (character === '(' || character === '{' || character === '[') depth++;
    else if (character === ')' || character === '}' || character === ']')
      depth--;
    else if ((character === '+' || character === '-') && depth === 0) terms++;
  }
  return terms;
}

function ambiguousIntegrandFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  if (course !== 'calculus-bc') return [];
  const findings: ContentQualityFinding[] = [];
  for (const question of mcqs(questions)) {
    const mathText = [
      question.stem,
      ...question.options.flatMap((option) => [option.text, option.rationale]),
    ].join(' ');
    const integrals = /\\int\s*([\s\S]*?)(?:\\,\s*)?d\s*x\b/g;
    for (const match of mathText.matchAll(integrals)) {
      const integrand = match[1]?.trim() ?? '';
      if (topLevelTermCount(integrand) < 2) continue;
      findings.push({
        rule: 'ambiguous-integrand',
        course,
        questionId: question.id,
        message: 'group the full integrand in parentheses or braces before dx',
      });
      break;
    }
  }
  return findings;
}

/** Evaluate all review-defined content quality rules without filesystem access. */
export function checkContentQuality(
  input: QualityInput,
): ContentQualityFinding[] {
  const course = input.course.slug;
  return [
    ...stemTemplateFindings(course, input.questions),
    ...keyPositionFindings(course, input.questions),
    ...copiedScoringNoteFindings(course, input.questions),
    ...reusedNoteClauseFindings(course, input.questions),
    ...stimulusFindings(course, input.questions, input.stimuli),
    ...typedFrqFindings(input),
    ...mathFormattingFindings(course, input.questions),
    ...ambiguousIntegrandFindings(course, input.questions),
  ];
}
