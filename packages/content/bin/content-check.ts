import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { fileURLToPath } from 'node:url';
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

const root = fileURLToPath(new URL('../', import.meta.url));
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

function checkMathStrings(
  value: unknown,
  file: string,
  itemId: string,
  field = '$',
) {
  if (typeof value === 'string') {
    if (/[\u2013\u2014]/.test(value)) {
      failed = true;
      console.error(
        `${path.relative(process.cwd(), file)}: item ${itemId}, field ${field}: use a plain hyphen instead of an en or em dash`,
      );
    }
    for (const problem of findMathProblems(value, {
      allowLineFeeds:
        /\.ya?ml$/i.test(file) ||
        (path.basename(file) === 'stimuli.json' && field === 'body'),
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
    const qdir = path.join(questionsRoot, course.slug);
    try {
      for (const file of (await readdir(qdir)).filter(isQuestionDataFile)) {
        const questionFile = path.join(qdir, file);
        const parsed = JSON.parse(
          await readFile(questionFile, 'utf8'),
        ) as unknown;
        const values = Array.isArray(parsed) ? parsed : [parsed];
        for (const value of values) {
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
      `${course.title}: correct answer is uniquely longest in ${lengthShare.longestCorrect}/${lengthShare.multipleChoice} multiple-choice questions (${sharePercent.toFixed(1)}%)`,
    );
    if (lengthShare.share > 0.3) {
      failed = true;
      console.error(
        `${course.slug}: correct answer length share exceeds decision 38 maximum of 30%`,
      );
    }
    console.log(
      `${course.title}: rationale prefix failures ${styleReport.rationalePrefixFailures}, lowercase starts ${styleReport.rationaleLowercaseStarts}, mixed capitalization ${styleReport.mixedCapitalization}, mixed terminal punctuation ${styleReport.mixedTerminalPunctuation}`,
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
    try {
      const value: unknown = JSON.parse(await readFile(stimulusFile, 'utf8'));
      if (!Array.isArray(value))
        throw new Error('stimuli.json must contain an array');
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
    const stimulusIds = new Set(stimuli.map((stimulus) => stimulus.id));
    const stimulusById = new Map(
      stimuli.map((stimulus) => [stimulus.id, stimulus]),
    );
    const usedStimuli = new Set<string>();
    const stimulusGroups = new Map<string, Question[]>();
    let missingCalculatorFlags = 0;
    let missingFictionalPsychSummaries = 0;
    for (const question of courseQuestions) {
      if (question.stimulusId) {
        usedStimuli.add(question.stimulusId);
        if (question.kind === 'mcq') {
          stimulusGroups.set(question.stimulusId, [
            ...(stimulusGroups.get(question.stimulusId) ?? []),
            question,
          ]);
        }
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
      if (question.kind === 'mcq') {
        const calculatorValid =
          course.slug === 'calculus-bc'
            ? question.calculator === 'none' ||
              question.calculator === 'required'
            : question.calculator === undefined;
        if (!calculatorValid) missingCalculatorFlags++;
      } else if (
        question.kind === 'frq' &&
        (question.frqType === 'article-analysis' ||
          question.frqType === 'evidence-based') &&
        !/practice summary of a fictional study/i.test(
          `${question.stem}\n${stimulusById.get(question.stimulusId ?? '')?.body ?? ''}`,
        )
      ) {
        missingFictionalPsychSummaries++;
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
    for (const [id, group] of stimulusGroups) {
      const invalidSet =
        course.slug === 'calculus-bc'
          ? group.length > 1
          : group.length < 2 || group.length > 5;
      if (invalidSet) {
        failed = true;
        console.error(
          `${course.slug}: stimulus set ${id} has ${group.length} items; sets must contain 2-5 items (singletons are Calculus-only)`,
        );
      }
    }
    const partSlots = course.mockExam.sectionII.parts.flatMap((part) =>
      part.kind === 'free-response' ? part.slots : [],
    );
    const shortages = new Map<string, number>();
    for (const slot of partSlots) {
      const available = courseQuestions.filter(
        (question) =>
          question.kind === 'frq' &&
          question.frqType === slot.frqType &&
          question.rubric.reduce((sum, item) => sum + item.points, 0) ===
            slot.points,
      ).length;
      shortages.set(
        slot.frqType,
        Math.max(
          shortages.get(slot.frqType) ?? 0,
          partSlots.filter((item) => item.frqType === slot.frqType).length -
            available,
        ),
      );
    }
    const fullMcqParts = course.mockExam.sectionI.parts.filter(
      (part) => part.kind === 'multiple-choice',
    );
    const requiredFlags = fullMcqParts
      .filter((part) => part.calculator)
      .map((part) => part.calculator);
    const calculatorShortage = requiredFlags.some(
      (flag) =>
        courseQuestions.filter(
          (question) => question.kind === 'mcq' && question.calculator === flag,
        ).length <
        fullMcqParts
          .filter((part) => part.calculator === flag)
          .reduce((sum, part) => sum + part.questionCount, 0),
    );
    const typedShortage = [...shortages.values()].some(
      (shortage) => shortage > 0,
    );
    const fullMcqCount = fullMcqParts.reduce(
      (sum, part) => sum + part.questionCount,
      0,
    );
    const requiredSetCount =
      {
        biology: 4,
        'physics-1': 3,
        psychology: 4,
        'calculus-bc': 0,
      }[course.slug] ?? 0;
    const stimulusSets = [...stimulusGroups.values()].filter(
      (group) => group.length > 1,
    );
    const stimulusSetShortage = stimulusSets.length < requiredSetCount;
    const minimumSetItems = stimulusSets
      .slice(0, requiredSetCount)
      .reduce((sum, group) => sum + group.length, 0);
    const discreteNeed = fullMcqCount - minimumSetItems;
    const discreteCount = courseQuestions.filter(
      (question) => question.kind === 'mcq' && !question.stimulusId,
    ).length;
    const discreteShortage = discreteCount < discreteNeed;
    const mockFactors = [
      ...partSlots.map((slot) => {
        const available = courseQuestions.filter(
          (question) =>
            question.kind === 'frq' && question.frqType === slot.frqType,
        ).length;
        const needed = partSlots.filter(
          (item) => item.frqType === slot.frqType,
        ).length;
        return needed
          ? Math.floor(available / needed)
          : Number.MAX_SAFE_INTEGER;
      }),
      ...[...new Set(requiredFlags)].map((flag) => {
        const available = courseQuestions.filter(
          (question) => question.kind === 'mcq' && question.calculator === flag,
        ).length;
        const needed = fullMcqParts
          .filter((part) => part.calculator === flag)
          .reduce((sum, part) => sum + part.questionCount, 0);
        return Math.floor(available / needed);
      }),
      Math.floor(discreteCount / Math.max(1, discreteNeed)),
      requiredSetCount
        ? Math.floor(stimulusSets.length / requiredSetCount)
        : Number.MAX_SAFE_INTEGER,
    ];
    const distinctMocks = Math.min(...mockFactors);
    console.log(
      `${course.title}: bank supports ${distinctMocks} distinct full mocks`,
    );
    if (
      typedShortage ||
      calculatorShortage ||
      discreteShortage ||
      stimulusSetShortage
    ) {
      // TODO(content workstreams BIO/CALC/PHYS/PSYCH): add typed FRQs, calculator flags and stimulus sets before this becomes blocking.
      console.warn(
        `${course.slug}: mock bank capacity incomplete: typed FRQ shortage ${typedShortage}, missing calculator flags ${missingCalculatorFlags}, calculator split shortage ${calculatorShortage}, stimulus-set shortage ${stimulusSetShortage}, discrete-item shortage ${discreteShortage}`,
      );
    }
    if (missingFictionalPsychSummaries > 0) {
      // TODO(content workstream PSYCH): write source summaries as fictional practice studies.
      console.warn(
        `${course.slug}: ${missingFictionalPsychSummaries} typed FRQs need the fictional-study notice`,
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
    console.error(`${dir.name}: ${String(error)}`);
  }
}
console.table(rows);
console.log(
  `${rows.length} courses, ${rows.reduce((n, r) => n + r.units, 0)} units, ${rows.reduce((n, r) => n + r.topics, 0)} topics, ${rows.reduce((n, r) => n + r.questions, 0)} questions`,
);
if (failed) process.exitCode = 1;
