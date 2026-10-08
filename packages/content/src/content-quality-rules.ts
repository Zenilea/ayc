import { mcqs } from './mcq-shared';
import type { Course, Question, Stimulus } from './schema';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { ContentQualityFinding } from './content-quality-config';
import { checkStimulusQuality } from './stimulus-quality-rules';
import { checkContentPatternQuality } from './content-pattern-rules';
import { checkScoringNoteTemplateQuality } from './scoring-note-template-rules';
import { checkMcqStimulusTemplateQuality } from './mcq-stimulus-template-rules';
import { checkCriterionFrameQuality } from './criterion-frame-rules';
import { checkMcqFrameQuality } from './mcq-frame-rules';
import { checkMcqReuseQuality } from './mcq-reuse-rules';
import { checkMcqItemQuality } from './mcq-item-rules';
import { checkMcqFormQuality } from './mcq-form-rules';
import { checkSlotIntentQuality } from './slot-intent-rules';
import { checkStringWhitespaceQuality } from './string-whitespace-rules';
import { checkMathLostBackslashQuality } from './math-lost-backslash-rules';
import {
  checkMathCommandQuality,
  checkMathPercentQuality,
  checkOptionDuplicateQuality,
  checkRepeatedPhraseQuality,
} from './item-text-defect-rules';
import { checkMathDelimiterQuality } from './math-delimiters-rules';
import { checkMathMarkup } from './math-markup-rules';
import { checkStructuralContentQuality } from './structural-content-rules';
import { checkRubricPartLabelsQuality } from './rubric-part-label-rules';
import type { ContentStringSources } from './content-string-values';

export { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
export type {
  ContentQualityFinding,
  ContentQualityRule,
} from './content-quality-config';

type QualityInput = {
  course: Course;
  questions: Question[];
  stimuli: Stimulus[];
  sourceValues?: ContentStringSources;
};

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
          message:
            `answer is at option position ${position + 1} in ` +
            `${group.length}/${items.length} MCQs (${pool} pool); ` +
            'rebalance key positions',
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
      message:
        `${frqType} has ${typed.length} items; add at least ` +
        `${CONTENT_QUALITY_THRESHOLDS.typedFrqDepth.minimumPerType}`,
    });
  }
  return findings;
}

function mathSpans(text: string): string[] {
  return [...text.matchAll(/\$\$([\s\S]*?)\$\$|\$([^$]*?)\$/g)].map(
    (match) => match[1] ?? match[2] ?? '',
  );
}

const mathOutside = (text: string) =>
  text.replace(/\$\$[\s\S]*?\$\$|\$[^$]*\$/g, ' ');
const unicodeMathSymbolsOutside = /[∫∑√∞≤≥≠]/u;
const unicodeSuperSubscripts =
  /[\u00B2\u00B3\u00B9\u2070-\u209F\u1D2C-\u1DBF]/u;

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
          unicodeMathSymbolsOutside.test(outside) ||
          mathSpans(text).some((span) => unicodeSuperSubscripts.test(span)) ||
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

function topLevelEqualsIndex(expression: string): number {
  let depth = 0;
  for (let index = 0; index < expression.length; index++) {
    const character = expression[index];
    if (character === '(' || character === '{' || character === '[') depth++;
    else if (character === ')' || character === '}' || character === ']')
      depth--;
    else if (character === '=' && depth === 0) return index;
  }
  return -1;
}

const greekDifferentialCommands = [
  'alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta',
  'iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma',
  'tau|upsilon|phi|varphi|chi|psi|omega',
  'Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega',
].join('|');

const integralStarts = /\\int\b/g;

function containsAmbiguousIntegrand(span: string): boolean {
  const differential = new RegExp(
    '(?:\\\\,\\s*)?d\\s*(?:[A-Za-z]|\\\\(?:' +
      greekDifferentialCommands +
      '))(?![A-Za-z])',
  );
  for (const match of span.matchAll(integralStarts)) {
    const rest = span.slice(match.index! + match[0].length);
    const equals = topLevelEqualsIndex(rest);
    const possibleIntegrand = equals < 0 ? rest : rest.slice(0, equals);
    const differentialMatch = differential.exec(possibleIntegrand);
    if (!differentialMatch) continue;
    const integrand = possibleIntegrand
      .slice(0, differentialMatch.index)
      .trim();
    if (topLevelTermCount(integrand) >= 2) return true;
  }
  return false;
}

function ambiguousIntegrandFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  if (course !== 'calculus-bc') return [];
  const findings: ContentQualityFinding[] = [];
  for (const question of mcqs(questions)) {
    const fields = [
      question.stem,
      ...question.options.flatMap((option) => [option.text, option.rationale]),
    ];
    if (
      !fields.some((field) => mathSpans(field).some(containsAmbiguousIntegrand))
    ) {
      continue;
    }
    findings.push({
      rule: 'ambiguous-integrand',
      course,
      questionId: question.id,
      message:
        'group the full integrand in parentheses or braces before the differential',
    });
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
    ...checkStimulusQuality(course, input.questions, input.stimuli),
    ...checkContentPatternQuality(course, input.questions, input.stimuli),
    ...checkScoringNoteTemplateQuality(course, input.questions, input.stimuli),
    ...checkCriterionFrameQuality(course, input.questions),
    ...checkMcqStimulusTemplateQuality(course, input.questions, input.stimuli),
    ...checkMcqFrameQuality(course, input.questions, input.stimuli),
    ...checkMcqReuseQuality(course, input.questions),
    ...checkMcqItemQuality(course, input.questions),
    ...checkMcqFormQuality(course, input.questions),
    ...checkStructuralContentQuality(course, input.questions, input.stimuli),
    ...checkRubricPartLabelsQuality(course, input.questions),
    ...checkSlotIntentQuality(course, input.questions, input.stimuli),
    ...checkStringWhitespaceQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...checkMathLostBackslashQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...checkMathDelimiterQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...checkOptionDuplicateQuality(course, input.questions),
    ...checkRepeatedPhraseQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...checkMathPercentQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...checkMathCommandQuality(
      course,
      input.questions,
      input.stimuli,
      input.sourceValues,
    ),
    ...typedFrqFindings(input),
    ...mathFormattingFindings(course, input.questions),
    ...ambiguousIntegrandFindings(course, input.questions),
    ...checkMathMarkup(course, input.questions),
  ];
}
