import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAllQuestions, loadCourses } from '@ayc/content';
import {
  assertVertexSpendAllowed,
  BudgetGuard,
  buildFrqSolvePrompt,
  checkFrq,
  costOf,
  isFrq,
  lostRows,
  type FrqObservation,
  type FrqQuestion,
} from './blind-solve-core';
import { callGemini } from './vertex-call';
import { gradeFrq } from '../src/lib/grading';
import { quotaProject, vertexAuth } from '../src/lib/tutor/google-auth';

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

/** Dollars spent on items that failed, so a resumed run still counts them. */
async function readFailedSpend(file: string): Promise<number> {
  try {
    return (await readFile(file, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .reduce((sum, line) => sum + Number(JSON.parse(line).cost ?? 0), 0);
  } catch {
    return 0;
  }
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
  assertVertexSpendAllowed(process.argv);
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
  const failedFile = join(out, 'failed-spend.jsonl');
  const guard = new BudgetGuard(budget);
  guard.add(done.reduce((sum, o) => sum + o.cost, 0));
  guard.add(await readFailedSpend(failedFile));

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
        const outcome = await checkFrq(question, solver, guard, {
          solve: () =>
            callGemini({
              model: solver,
              prompt: buildFrqSolvePrompt(question),
              project,
              auth,
            }),
          grade: (answer) =>
            gradeFrq({
              course: question.id.replace(/-\d+\.\d+-q\d+$/, ''),
              stem: question.stem,
              rubric: question.rubric,
              answer,
            }),
        });
        if (outcome.ok) {
          done.push(outcome.observation);
          await appendFile(file, `${JSON.stringify(outcome.observation)}\n`);
        } else {
          failures += 1;
          if (outcome.cost > 0)
            await appendFile(
              failedFile,
              `${JSON.stringify({ id: outcome.id, cost: outcome.cost })}\n`,
            );
          console.error(
            `${outcome.id}: ${outcome.error instanceof Error ? outcome.error.message : String(outcome.error)}`,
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
