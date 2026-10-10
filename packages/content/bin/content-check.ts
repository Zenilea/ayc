import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { fileURLToPath } from 'node:url';
import { resolveContentRoot } from '../src/content-root.js';
import {
  CourseSchema,
  TopicSchema,
  QuestionSchema,
  StimulusSchema,
  assertUniqueFlashcardIds,
  checkMultipleChoiceStyle,
  longestCorrectOptionShare,
  type Question,
  type Topic,
} from '../src/schema.js';
import { isQuestionDataFile } from '../src/question-files.js';
import { findMathProblems } from '../src/math-lint.js';
import {
  checkContentQuality,
  CONTENT_QUALITY_THRESHOLDS,
  type ContentQualityRule,
} from '../src/content-quality-rules.js';
import { auditMockBank } from '../src/mock-bank-audit.js';
import {
  findHtmlTagsOutsideMath,
  findUnsupportedFigureClaims,
} from '../src/content-text-lint.js';
import { logNoteEchoSimilarityDistribution } from '../src/content-quality-report.js';
import { checkArithmeticRationales } from '../src/arithmetic-rationale-rules.js';

const defaultRoot = fileURLToPath(new URL('../', import.meta.url));
const usage = 'Usage: content-check [--root <dir>] | --help';
const argv = process.argv.slice(2);
const contentRoot = resolveContentRoot(argv, defaultRoot);
if ('help' in contentRoot) {
  console.log(usage);
  process.exit(0);
}
if ('error' in contentRoot) {
  console.error(`${usage}\n${contentRoot.error}`);
  process.exit(2);
}
const root = contentRoot.root;
const hasExplicitRoot = argv.length > 0;
if (hasExplicitRoot) {
  try {
    if (!(await stat(path.join(root, 'courses'))).isDirectory()) {
      throw new Error();
    }
  } catch {
    console.error(`content-check: --root ${root} has no courses directory`);
    process.exit(2);
  }
}
const coursesRoot = path.join(root, 'courses');
const questionsRoot = path.join(root, 'questions');
let failed = false;
const rows: {
  course: string;
  units: number;
  topics: number;
  questions: number;
  longestCorrectShare: string;
  rationalePrefixFailures: number;
  rationaleLowercaseStarts: number;
  mixedCapitalization: number;
  mixedTerminalPunctuation: number;
}[] = [];
const qualityRuleNames: ContentQualityRule[] = [
  'stem-template',
  'key-position',
  'copied-scoring-note',
  'reused-note-clause',
  'stimulus-first-sentence-reuse',
  'label-table-stimulus',
  'stimulus-repetition',
  'stimulus-share',
  'uniform-stimulus-set-size',
  'typed-frq-depth',
  'math-formatting',
  'ambiguous-integrand',
  'repeated-rationale',
  'repeated-linked-stem',
  'repeated-stimulus-sequence',
  'table-skeleton',
  'excess-precision',
  'copied-scoring-note-sentence',
  'note-echoes-criterion',
  'note-frame',
  'duplicate-note-in-item',
  'duplicate-note-across-items',
  'identical-option-set',
  'repeated-option-ideas',
  'repeated-non-linked-stem-frame',
  'rationale-opener-share',
  'stripped-rationale',
  'stimulus-frame',
  'acronym-case',
  'rationale-phrase-frame',
  'note-correction',
  'note-case',
  'header-paste',
  'criterion-frame',
  'slot-intent',
  'string-whitespace',
  'math-lost-backslash',
  'math-delimiters',
  'grab-bag-stimulus',
  'duplicate-rationale-in-item',
  'math-markup',
  'mcq-stem-form',
  'mcq-option-form',
  'rationale-arithmetic',
  'tex-paren-script',
  'rubric-part-labels',
  'stale-referent',
  'closing-repeat',
  'note-substance',
  'lumped-criterion',
  'giveaway',
  'option-duplicate',
  'repeated-phrase',
  'math-percent',
  'math-mangled-command',
];
const sampledFindingRules = new Set<ContentQualityRule>([
  'repeated-option-ideas',
  'repeated-non-linked-stem-frame',
  'rationale-opener-share',
  'slot-intent',
]);
const advisoryFindings: {
  course: string;
  questionId?: string;
  message: string;
  rule: string;
}[] = [];
const courseSlugs: string[] = [];

function checkMathStrings(
  value: unknown,
  file: string,
  itemId: string,
  field = '$',
) {
  if (typeof value === 'string') {
    for (const tag of findHtmlTagsOutsideMath(value)) {
      failed = true;
      console.error(
        `${path.relative(process.cwd(), file)}: item ${itemId}, ` +
          `field ${field}: HTML tag ${tag} is unsupported outside math`,
      );
    }
    if (field === 'stem' || path.basename(file) === 'stimuli.json') {
      for (const claim of findUnsupportedFigureClaims(value)) {
        failed = true;
        console.error(
          `${path.relative(process.cwd(), file)}: item ${itemId}, field ${field}: unsupported figure claim "${claim}"`,
        );
      }
    }
    if (/[\u2013\u2014]/.test(value)) {
      failed = true;
      console.error(
        `${path.relative(process.cwd(), file)}: item ${itemId}, ` +
          `field ${field}: use a plain hyphen instead of an en or em dash`,
      );
    }
    for (const problem of findMathProblems(value, {
      allowLineFeeds:
        /\.ya?ml$/i.test(file) ||
        (path.basename(file) === 'stimuli.json' && field === 'body') ||
        (isQuestionDataFile(path.basename(file)) && field === 'stem'),
    })) {
      failed = true;
      console.error(
        `${path.relative(process.cwd(), file)}: item ${itemId}, field ${field}: ${problem}`,
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      checkMathStrings(entry, file, itemId, `${field}[${index}]`),
    );
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      checkMathStrings(
        entry,
        file,
        itemId,
        field === '$' ? key : `${field}.${key}`,
      );
    }
  }
}

for (const dir of (await readdir(coursesRoot, { withFileTypes: true })).filter(
  (d) => d.isDirectory(),
)) {
  try {
    const courseFile = path.join(coursesRoot, dir.name, 'course.yaml');
    const rawCourse: unknown = YAML.parse(await readFile(courseFile, 'utf8'));
    const course = CourseSchema.parse(rawCourse);
    courseSlugs.push(course.slug);
    checkMathStrings(rawCourse, courseFile, course.slug);
    let topics = 0;
    const courseTopics: Topic[] = [];
    for (const unit of course.units) {
      const topicDir = path.join(
        coursesRoot,
        course.slug,
        'units',
        String(unit.number),
        'topics',
      );
      try {
        for (const file of (await readdir(topicDir)).filter((f) =>
          /\.ya?ml$/.test(f),
        )) {
          const topicFile = path.join(topicDir, file);
          const rawTopic: unknown = YAML.parse(
            await readFile(topicFile, 'utf8'),
          );
          const topic = TopicSchema.parse(rawTopic);
          checkMathStrings(rawTopic, topicFile, topic.id);
          courseTopics.push(topic);
          topics++;
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
    }
    assertUniqueFlashcardIds(courseTopics);
    let questions = 0;
    const courseQuestions: Question[] = [];
    const sourceQuestionValues: unknown[] = [];
    const qdir = path.join(questionsRoot, course.slug);
    try {
      for (const file of (await readdir(qdir)).filter(isQuestionDataFile)) {
        const questionFile = path.join(qdir, file);
        const parsed = JSON.parse(
          await readFile(questionFile, 'utf8'),
        ) as unknown;
        const values = Array.isArray(parsed) ? parsed : [parsed];
        for (const value of values) {
          sourceQuestionValues.push(value);
          let question: Question;
          try {
            question = QuestionSchema.parse(value);
          } catch (error) {
            failed = true;
            const itemId =
              value && typeof value === 'object' && 'id' in value
                ? ` (${String(value.id)})`
                : '';
            console.error(
              `${path.relative(process.cwd(), questionFile)}${itemId}: invalid question: ${String(error)}`,
            );
            continue;
          }
          checkMathStrings(value, questionFile, question.id);
          courseQuestions.push(question);
          questions++;
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const lengthShare = longestCorrectOptionShare(courseQuestions);
    const styleReport = checkMultipleChoiceStyle(courseQuestions);
    const sharePercent = lengthShare.share * 100;
    console.log(
      `${course.title}: correct answer is uniquely longest in ` +
        `${lengthShare.longestCorrect}/${lengthShare.multipleChoice} ` +
        `multiple-choice questions ` +
        `(${sharePercent.toFixed(1)}%)`,
    );
    if (
      lengthShare.share > CONTENT_QUALITY_THRESHOLDS.longestCorrectOptionShare
    ) {
      failed = true;
      console.error(
        `${course.slug}: correct answer length share exceeds decision 38 maximum of 25%`,
      );
    }
    console.log(
      `${course.title}: rationale prefix failures ${styleReport.rationalePrefixFailures}, ` +
        `lowercase starts ${styleReport.rationaleLowercaseStarts}, ` +
        `mixed capitalization ${styleReport.mixedCapitalization}, ` +
        `mixed terminal punctuation ${styleReport.mixedTerminalPunctuation}`,
    );
    if (styleReport.findings.length > 0) {
      failed = true;
      for (const finding of styleReport.findings) {
        const option = finding.optionKey ? ` option ${finding.optionKey}` : '';
        console.error(
          `${course.slug}: ${finding.questionId}${option}: ${finding.rule}`,
        );
      }
    }
    const stimulusFile = path.join(qdir, 'stimuli.json');
    let stimuli: { id: string; title: string; body: string }[] = [];
    let sourceStimulusValues: unknown[] = [];
    try {
      const value: unknown = JSON.parse(await readFile(stimulusFile, 'utf8'));
      if (!Array.isArray(value))
        throw new Error('stimuli.json must contain an array');
      sourceStimulusValues = value;
      stimuli = value.map((item) => StimulusSchema.parse(item));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        failed = true;
        console.error(
          `${course.slug}: invalid stimuli catalog: ${String(error)}`,
        );
      }
    }
    for (const stimulus of stimuli) {
      checkMathStrings(stimulus, stimulusFile, stimulus.id);
    }
    const arithmeticReport = checkArithmeticRationales(
      course.slug,
      courseQuestions,
    );
    console.log(
      `${course.slug}: rationale arithmetic equalities checked ${arithmeticReport.equalitiesChecked}`,
    );
    const qualityFindings = [
      ...checkContentQuality({
        course,
        questions: courseQuestions,
        stimuli,
        sourceValues: {
          questions: sourceQuestionValues,
          stimuli: sourceStimulusValues,
        },
      }),
      ...arithmeticReport.findings,
    ];
    advisoryFindings.push(
      ...qualityFindings.filter((finding) => finding.advisory),
    );
    logNoteEchoSimilarityDistribution(course.slug, courseQuestions, stimuli);
    for (const rule of qualityRuleNames) {
      const ruleFindings = qualityFindings.filter(
        (finding) => finding.rule === rule,
      );
      const findingLabel =
        rule === 'giveaway' ? 'advisory candidates' : 'violations';
      console.log(
        `${course.slug}: ${rule}: ${ruleFindings.length} ${findingLabel}`,
      );
      for (const finding of ruleFindings) {
        if (!finding.advisory) failed = true;
        const questionIds = finding.questionIds ?? [];
        const examples = sampledFindingRules.has(finding.rule)
          ? questionIds.slice(0, 3)
          : questionIds;
        const remaining = questionIds.length - examples.length;
        const stimulusIds = finding.stimulusIds ?? [];
        const stimulusExamples = sampledFindingRules.has(finding.rule)
          ? stimulusIds.slice(0, 3)
          : stimulusIds;
        const remainingStimuli = stimulusIds.length - stimulusExamples.length;
        const subjects = [
          examples.length
            ? `questions ${examples.join(', ')}` +
              (remaining > 0 ? ` and ${remaining} more` : '')
            : finding.questionId
              ? `question ${finding.questionId}`
              : undefined,
          stimulusExamples.length
            ? `stimuli ${stimulusExamples.join(', ')}` +
              (remainingStimuli > 0 ? ` and ${remainingStimuli} more` : '')
            : undefined,
        ]
          .filter((subject) => subject !== undefined)
          .join('; ');
        console.error(
          `${course.slug}: ${subjects}: ${finding.message} [${finding.rule}]`,
        );
      }
    }
    const stimulusIds = new Set(stimuli.map((stimulus) => stimulus.id));
    const stimulusById = new Map(
      stimuli.map((stimulus) => [stimulus.id, stimulus]),
    );
    const usedStimuli = new Set<string>();
    const missingFictionalPsychSummaries: string[] = [];
    for (const question of courseQuestions) {
      if (question.stimulusId) {
        usedStimuli.add(question.stimulusId);
      }
      if (
        question.kind === 'frq' &&
        question.frqType &&
        !course.mockExam.sectionII.parts.some(
          (part) =>
            part.kind === 'free-response' &&
            part.slots.some((slot) => slot.frqType === question.frqType),
        )
      ) {
        failed = true;
        console.error(
          `${course.slug}: FRQ ${question.id} uses type ${question.frqType} outside its exam format`,
        );
      }
      if (
        question.kind === 'frq' &&
        (question.frqType === 'article-analysis' ||
          question.frqType === 'evidence-based') &&
        !/practice summary of a fictional study/i.test(
          `${question.stem}\n${stimulusById.get(question.stimulusId ?? '')?.body ?? ''}`,
        )
      ) {
        missingFictionalPsychSummaries.push(question.id);
      }
    }
    for (const id of stimulusIds) {
      if (!id.startsWith(`${course.slug}-`)) {
        failed = true;
        console.error(
          `${course.slug}: stimulus ${id} must use its course slug`,
        );
      }
      if (!usedStimuli.has(id)) {
        failed = true;
        console.error(`${course.slug}: unused stimulus ${id}`);
      }
    }
    for (const id of usedStimuli) {
      if (!stimulusIds.has(id)) {
        failed = true;
        console.error(`${course.slug}: unknown stimulus ${id}`);
      }
    }
    const mockAudit = auditMockBank(course, courseQuestions);
    for (const set of mockAudit.invalidStimulusSets) {
      failed = true;
      console.error(
        `${course.slug}: stimulus set ${set.id} has ${set.size} items; ` +
          'sets must contain 2-5 items (singletons are Calculus-only)',
      );
    }
    console.log(
      `${course.title}: bank supports ${mockAudit.distinctFullMocks} distinct full mocks`,
    );
    if (
      mockAudit.typedFrqShortage ||
      mockAudit.missingCalculatorFlags > 0 ||
      mockAudit.calculatorSplitShortage ||
      mockAudit.discreteItemShortage ||
      mockAudit.stimulusSetShortage ||
      mockAudit.distinctFullMocks < 3
    ) {
      failed = true;
      console.error(
        `${course.slug}: mock bank capacity invalid: ` +
          `typed FRQ shortage ${mockAudit.typedFrqShortage}, ` +
          `missing calculator flags ${mockAudit.missingCalculatorFlags}, ` +
          `calculator split shortage ${mockAudit.calculatorSplitShortage}, ` +
          `stimulus-set shortage ${mockAudit.stimulusSetShortage}, ` +
          `discrete-item shortage ${mockAudit.discreteItemShortage}; ` +
          'at least 3 distinct full mocks are required',
      );
    }
    if (missingFictionalPsychSummaries.length > 0) {
      failed = true;
      console.error(
        `${course.slug}: typed FRQs need the fictional-study notice: ${missingFictionalPsychSummaries.join(', ')}`,
      );
    }
    rows.push({
      course: course.title,
      units: course.units.length,
      topics,
      questions,
      longestCorrectShare: `${sharePercent.toFixed(1)}%`,
      rationalePrefixFailures: styleReport.rationalePrefixFailures,
      rationaleLowercaseStarts: styleReport.rationaleLowercaseStarts,
      mixedCapitalization: styleReport.mixedCapitalization,
      mixedTerminalPunctuation: styleReport.mixedTerminalPunctuation,
    });
  } catch (error) {
    failed = true;
    const location = hasExplicitRoot
      ? ` (${path.relative(process.cwd(), path.join(coursesRoot, dir.name))})`
      : '';
    console.error(`${dir.name}${location}: ${String(error)}`);
  }
}
console.table(rows);
console.log('Review candidates (advisory)');
for (const slug of courseSlugs) {
  const courseFindings = advisoryFindings.filter(
    (finding) => finding.course === slug,
  );
  for (const rule of [
    'near-duplicate-option',
    'unacceptable-close-to-acceptable',
    'giveaway',
  ]) {
    const candidates = courseFindings.filter(
      (finding) => finding.rule === rule,
    );
    console.log(`${slug}: ${rule}: ${candidates.length} candidates`);
    for (const finding of candidates) {
      console.log(
        `${slug}: ${finding.questionId ?? 'unknown item'}: ${finding.message} [${finding.rule}]`,
      );
    }
  }
}
console.log(
  `${rows.length} courses, ${rows.reduce((n, r) => n + r.units, 0)} units, ` +
    `${rows.reduce((n, r) => n + r.topics, 0)} topics, ` +
    `${rows.reduce((n, r) => n + r.questions, 0)} questions`,
);
if (failed) process.exitCode = 1;
