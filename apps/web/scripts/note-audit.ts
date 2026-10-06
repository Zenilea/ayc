import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAllQuestions, loadCourses } from '@ayc/content';
import { gradeFrq } from '../src/lib/grading';
import {
  buildNoteAuditCases,
  buildNoteAuditReport,
  runNoteAuditCases,
  type NoteAuditCase,
  type NoteAuditOutcome,
  renderNoteAuditMarkdown,
} from './note-audit-core';

const defaultCourses = ['biology', 'calculus-bc', 'physics-1', 'psychology'];

type Options = {
  courses?: string[];
  unit?: number;
  limit?: number;
  concurrency: number;
  out: string;
  dryRun: boolean;
};

function parseArgs(args: string[]): Options {
  const options: Options = {
    concurrency: 4,
    out: './note-audit-output',
    dryRun: false,
  };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--help') {
      console.log(
        'Usage: node --import tsx apps/web/scripts/note-audit.ts [--course <slugs>] [--unit <n>] [--limit <n>] [--concurrency <n>] [--out <dir>] [--dry-run]',
      );
      process.exit(0);
    } else if (arg === '--course') {
      const courses = requiredValue(args, ++index, arg)
        .split(',')
        .map((course) => course.trim())
        .filter(Boolean);
      options.courses = [...(options.courses ?? []), ...courses];
    } else if (arg === '--unit')
      options.unit = positiveInteger(requiredValue(args, ++index, arg), arg);
    else if (arg === '--limit')
      options.limit = positiveInteger(requiredValue(args, ++index, arg), arg);
    else if (arg === '--concurrency')
      options.concurrency = positiveInteger(
        requiredValue(args, ++index, arg),
        arg,
      );
    else if (arg === '--out') options.out = requiredValue(args, ++index, arg);
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (options.courses?.length === 0)
    throw new Error('--course needs at least one course slug.');
  return options;
}

function requiredValue(args: string[], index: number, option: string): string {
  const value = args[index];
  if (!value || value.startsWith('--'))
    throw new Error(`${option} needs a value.`);
  return value;
}

function positiveInteger(value: string, option: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1)
    throw new Error(`${option} must be a positive integer.`);
  return parsed;
}

async function run() {
  const options = parseArgs(process.argv.slice(2));
  const knownCourses = await loadCourses();
  const selectedSlugs = options.courses ?? defaultCourses;
  const missing = selectedSlugs.filter(
    (slug) => !knownCourses.some((course) => course.slug === slug),
  );
  if (missing.length)
    throw new Error(`Unknown course slug(s): ${missing.join(', ')}.`);

  const selections = await Promise.all(
    selectedSlugs.map(async (slug) => {
      const questions = await getAllQuestions(slug);
      return {
        slug,
        questions,
        ...buildNoteAuditCases(slug, questions, options.unit, options.limit),
      };
    }),
  );
  const cases = selections.flatMap((selection) => selection.cases);
  const questionById = new Map(
    selections.flatMap((selection) =>
      selection.questions.map((question) => [question.id, question] as const),
    ),
  );
  const results = options.dryRun
    ? cases.map((test): NoteAuditOutcome => ({ test, awarded: null }))
    : await runNoteAuditCases(
        cases,
        (test) => gradeCase(test, questionById),
        options.concurrency,
      );
  const courseReports = selections.map((selection) => {
    const courseResults = results.filter(
      (result) => result.test.course === selection.slug,
    );
    return {
      course: selection.slug,
      questionCount: selection.questionCount,
      caseCount: selection.cases.length,
      rowCount: selection.cases.reduce(
        (sum, test) => sum + test.rows.length,
        0,
      ),
      mismatchCount: courseResults.reduce(
        (sum, result) => sum + mismatchCount(result),
        0,
      ),
      errorCount: courseResults.filter((result) => result.error).length,
      skippedQuestionIds: selection.skippedQuestionIds,
    };
  });
  const report = buildNoteAuditReport(
    new Date().toISOString(),
    courseReports,
    results,
  );
  const outputDir = resolve(options.out);
  await mkdir(outputDir, { recursive: true });
  await Promise.all([
    writeFile(
      resolve(outputDir, 'note-audit.json'),
      `${JSON.stringify({ dryRun: options.dryRun, ...report }, null, 2)}\n`,
    ),
    writeFile(
      resolve(outputDir, 'note-audit.md'),
      renderNoteAuditMarkdown(report),
    ),
  ]);
  console.log(
    `${options.dryRun ? 'Assembled' : 'Graded'} ${cases.length} scoring-note cases for ${selections.length} course(s).`,
  );
  console.log(`Reports: ${outputDir}/note-audit.json and note-audit.md`);
}

async function gradeCase(
  test: NoteAuditCase,
  questionById: Map<
    string,
    Awaited<ReturnType<typeof getAllQuestions>>[number]
  >,
) {
  const question = questionById.get(test.questionId);
  if (!question || question.kind !== 'frq')
    throw new Error(
      `FRQ ${test.questionId} is missing from the question bank.`,
    );
  return gradeFrq({
    course: test.course,
    stem: question.stem,
    rubric: question.rubric,
    answer: test.answer,
  });
}

function mismatchCount(result: NoteAuditOutcome): number {
  if (!result.awarded) return 0;
  return result.test.expectedPoints.filter(
    (expected, index) => result.awarded?.[index] !== expected,
  ).length;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  run().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'Scoring-note audit failed.',
    );
    process.exitCode = 1;
  });
}
