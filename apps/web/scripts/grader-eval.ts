import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAllQuestions, getCourse } from '@ayc/content';
import { gradeFrq, type FrqGrade } from '../src/lib/grading';

export type GraderEvalCase = {
  questionId: string;
  answer: string;
  expectedPoints: number[];
};

export type GraderEvalResult = {
  exactMatches: number;
  withinOnePoint: number;
  criterionCount: number;
  exactRate: number;
  withinOneRate: number;
};

export function scoreEvaluation(
  cases: GraderEvalCase[],
  actualPoints: number[][],
): GraderEvalResult {
  if (cases.length !== actualPoints.length)
    throw new Error('Evaluation result count does not match fixture count.');
  let exactMatches = 0;
  let withinOnePoint = 0;
  let criterionCount = 0;
  cases.forEach((item, caseIndex) => {
    const actual = actualPoints[caseIndex]!;
    if (item.expectedPoints.length !== actual.length)
      throw new Error(`Criterion count mismatch for ${item.questionId}.`);
    item.expectedPoints.forEach((expected, criterionIndex) => {
      const awarded = actual[criterionIndex]!;
      criterionCount += 1;
      if (awarded === expected) exactMatches += 1;
      if (Math.abs(awarded - expected) <= 1) withinOnePoint += 1;
    });
  });
  return {
    exactMatches,
    withinOnePoint,
    criterionCount,
    exactRate: criterionCount ? exactMatches / criterionCount : 0,
    withinOneRate: criterionCount ? withinOnePoint / criterionCount : 0,
  };
}

export async function evaluateCases(
  cases: GraderEvalCase[],
  grader: (item: GraderEvalCase) => Promise<FrqGrade>,
): Promise<GraderEvalResult> {
  const grades: FrqGrade[] = [];
  for (const item of cases) grades.push(await grader(item));
  return scoreEvaluation(
    cases,
    grades.map((grade) => grade.criteria.map((criterion) => criterion.awarded)),
  );
}

async function loadGoldenCases(): Promise<GraderEvalCase[]> {
  const fixtureUrl = new URL(
    './grader-eval-fixtures/golden.json',
    import.meta.url,
  );
  return JSON.parse(await readFile(fixtureUrl, 'utf8')) as GraderEvalCase[];
}

async function run() {
  const cases = await loadGoldenCases();
  const questionById = new Map<
    string,
    Awaited<ReturnType<typeof getAllQuestions>>[number]
  >();
  for (const course of await getCourseSlugs(cases)) {
    for (const question of await getAllQuestions(course))
      questionById.set(question.id, question);
  }
  const threshold = Number(process.env.AYC_GRADER_EVAL_MIN_EXACT ?? 0.85);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1)
    throw new Error('AYC_GRADER_EVAL_MIN_EXACT must be between 0 and 1.');

  const result = await evaluateCases(cases, async (item) => {
    const question = questionById.get(item.questionId);
    if (!question || question.kind !== 'frq' || !question.rubric)
      throw new Error(
        `FRQ ${item.questionId} is missing from the question bank.`,
      );
    if (question.rubric.length !== item.expectedPoints.length)
      throw new Error(`Fixture rubric does not match ${item.questionId}.`);
    return gradeFrq({
      course: question.id.split('-')[0]!,
      stem: question.stem,
      rubric: question.rubric,
      answer: item.answer,
    });
  });

  console.log(
    `Exact criterion agreement: ${result.exactMatches}/${result.criterionCount} ` +
      `(${(result.exactRate * 100).toFixed(1)}%)`,
  );
  console.log(
    `Within one point: ${result.withinOnePoint}/${result.criterionCount} ` +
      `(${(result.withinOneRate * 100).toFixed(1)}%)`,
  );
  console.log(`Exact-match threshold: ${(threshold * 100).toFixed(1)}%`);
  if (result.exactRate < threshold) {
    process.exitCode = 1;
  }
}

async function getCourseSlugs(cases: GraderEvalCase[]): Promise<string[]> {
  const slugs = new Set<string>();
  for (const item of cases) {
    const slug = item.questionId.replace(/-\d+\.\d+-q\d+$/, '');
    const course = await getCourse(slug);
    if (!course)
      throw new Error(`Course for ${item.questionId} was not found.`);
    slugs.add(course.slug);
  }
  return [...slugs];
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  run().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'Grader evaluation failed.',
    );
    process.exitCode = 1;
  });
}
