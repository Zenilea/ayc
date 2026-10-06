import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { fileURLToPath } from 'node:url';
import {
  CourseSchema,
  TopicSchema,
  QuestionSchema,
  assertUniqueFlashcardIds,
  checkMultipleChoiceStyle,
  longestCorrectOptionShare,
  type Question,
  type Topic,
} from '../src/schema.js';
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
      allowNewlines: /\.ya?ml$/i.test(file),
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
    const courseQuestions = [];
    const qdir = path.join(questionsRoot, course.slug);
    try {
      for (const file of (await readdir(qdir)).filter((f) =>
        f.endsWith('.json'),
      )) {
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
