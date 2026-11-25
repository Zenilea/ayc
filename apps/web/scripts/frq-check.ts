import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAllQuestions, loadCourses } from '@ayc/content';
import {
  BudgetGuard,
  buildFrqSolvePrompt,
  costOf,
  isFrq,
  lostRows,
  type FrqObservation,
  type FrqQuestion,
} from './blind-solve-core';
import { callGemini } from './vertex-call';
import { gradeFrq } from '../src/lib/grading';
import { quotaProject, vertexAuth } from '../src/lib/tutor/google-auth';

/** gradeFrq reports no token usage, so each grade is billed at this estimate. */
const GRADE_COST_ESTIMATE = 0.01;

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

async function readDone(file: string): Promise<FrqObservation[]> {
  try {
    return (await readFile(file, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as FrqObservation);
  } catch {
    return [];
  }
}

async function run() {
  const solver = arg('solver', 'gemini-3.1-pro-preview')!;
  costOf(solver, { input: 0, output: 0, thinking: 0 });
  const budget = Number(arg('budget', '40'));
  const concurrency = Number(arg('concurrency', '6'));
  const limit = arg('limit') ? Number(arg('limit')) : undefined;
  const out = resolve(arg('out') ?? '');
  if (!arg('out')) throw new Error('--out <directory> is required.');

  const questions: FrqQuestion[] = [];
  for (const course of await loadCourses())
    for (const question of await getAllQuestions(course))
      if (isFrq(question)) questions.push(question);
  const targets = questions.slice(0, limit ?? questions.length);

  await mkdir(out, { recursive: true });
  const file = join(out, 'observations.jsonl');
  const done = await readDone(file);
  const seen = new Set(done.map((o) => o.id));
  const guard = new BudgetGuard(budget);
  guard.add(done.reduce((sum, o) => sum + o.cost, 0));

  const auth = vertexAuth();
  const project =
    process.env.AYC_GCP_PROJECT?.trim() ||
    quotaProject(await auth.credentials());
  if (!project) throw new Error('Set AYC_GCP_PROJECT.');

  const pending = targets.filter((q) => !seen.has(q.id));
  let cursor = 0;
  let failures = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < pending.length && !guard.exhausted) {
        const question = pending[cursor++]!;
        try {
          const { text, usage } = await callGemini({
            model: solver,
            prompt: buildFrqSolvePrompt(question),
            project,
            auth,
          });
          const grade = await gradeFrq({
            course: question.id.replace(/-\d+\.\d+-q\d+$/, ''),
            stem: question.stem,
            rubric: question.rubric,
            answer: text,
          });
          const observation: FrqObservation = {
            id: question.id,
            solver,
            awarded: grade.criteria.map((c) => c.awarded),
            max: grade.criteria.map((c) => c.max),
            answer: text,
            cost: costOf(solver, usage) + GRADE_COST_ESTIMATE,
          };
          guard.add(observation.cost);
          done.push(observation);
          await appendFile(file, `${JSON.stringify(observation)}\n`);
        } catch (error) {
          failures += 1;
          console.error(
            `${question.id}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }),
  );

  const flags = done
    .map((o) => ({
      id: o.id,
      lostRows: lostRows(o),
      awarded: o.awarded,
      max: o.max,
    }))
    .filter((o) => o.lostRows.length > 0);
  const stopped = guard.exhausted && cursor < pending.length;
  const report = {
    createdAt: new Date().toISOString(),
    solver,
    items: targets.length,
    checked: done.length,
    flagged: flags.length,
    spentDollars: guard.spent,
    stoppedOnBudget: stopped,
    failures,
  };
  await writeFile(
    join(out, 'flags.json'),
    `${JSON.stringify(flags, null, 2)}\n`,
  );
  await writeFile(
    join(out, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(JSON.stringify(report, null, 2));
  if (stopped) process.exitCode = 2;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'FRQ check failed.');
    process.exitCode = 1;
  });
}
