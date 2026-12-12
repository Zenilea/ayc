import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAllQuestions, getStimuli, loadCourses } from '@ayc/content';
import type { Stimulus } from '@ayc/content';
import {
  assertVertexSpendAllowed,
  BudgetGuard,
  buildPrompt,
  classify,
  corruptKey,
  costOf,
  isMcq,
  originalKey,
  parseReply,
  presentOptions,
  summarizePilot,
  type McqQuestion,
  type Observation,
  type PilotItem,
} from './blind-solve-core';
import { callGemini } from './vertex-call';
import { quotaProject, vertexAuth } from '../src/lib/tutor/google-auth';

type Options = {
  mode: 'pilot' | 'full';
  models: string[];
  passes: number;
  budget: number;
  out: string;
  concurrency: number;
  limit: number | undefined;
};

function parseArgs(argv: string[]): Options {
  const get = (name: string, fallback?: string) => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : fallback;
  };
  const mode = get('mode', 'pilot');
  if (mode !== 'pilot' && mode !== 'full')
    throw new Error('--mode must be pilot or full.');
  const out = get('out');
  if (!out) throw new Error('--out <directory> is required.');
  return {
    mode,
    models: (
      get('models', 'gemini-3.1-pro-preview,gemini-3.8-flash') ?? ''
    ).split(','),
    passes: Number(get('passes', '2')),
    budget: Number(get('budget', '80')),
    out: resolve(out),
    concurrency: Number(get('concurrency', '6')),
    limit: get('limit') ? Number(get('limit')) : undefined,
  };
}

async function loadBank() {
  const questions: McqQuestion[] = [];
  const stimuli = new Map<string, Stimulus>();
  for (const course of await loadCourses()) {
    for (const question of await getAllQuestions(course))
      if (isMcq(question)) questions.push(question);
    for (const stimulus of await getStimuli(course))
      stimuli.set(stimulus.id, stimulus);
  }
  return { questions, stimuli };
}

/** A fixed, course-balanced sample so a pilot is repeatable. */
function pilotSample(questions: McqQuestion[], size: number): McqQuestion[] {
  const byCourse = new Map<string, McqQuestion[]>();
  for (const question of questions) {
    const course = question.id.replace(/-\d+\.\d+-q\d+$/, '');
    byCourse.set(course, [...(byCourse.get(course) ?? []), question]);
  }
  const perCourse = Math.ceil(size / byCourse.size);
  const picked: McqQuestion[] = [];
  for (const [, list] of [...byCourse].sort(([x], [y]) => x.localeCompare(y)))
    for (let i = 0; i < Math.min(perCourse, list.length); i += 1)
      picked.push(list[Math.floor((i * list.length) / perCourse)]!);
  return picked.slice(0, size);
}

async function readObservations(file: string): Promise<Observation[]> {
  try {
    return (await readFile(file, 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Observation);
  } catch {
    return [];
  }
}

async function solveOnce(
  model: string,
  question: McqQuestion,
  pass: number,
  stimulus: Stimulus | undefined,
  project: string,
  auth: ReturnType<typeof vertexAuth>,
): Promise<Observation> {
  const presented = presentOptions(question, pass);
  const { text, usage } = await callGemini({
    model,
    prompt: buildPrompt(question, presented, stimulus),
    project,
    auth,
    json: true,
  });
  const reply = parseReply(text);
  return {
    id: question.id,
    model,
    pass,
    answer: reply ? originalKey(presented, reply.shown) : null,
    answerable: reply?.answerable ?? true,
    usage,
    cost: costOf(model, usage),
  };
}

async function run() {
  assertVertexSpendAllowed(process.argv);
  const options = parseArgs(process.argv.slice(2));
  for (const model of options.models)
    costOf(model, { input: 0, output: 0, thinking: 0 });
  const { questions, stimuli } = await loadBank();
  const targets =
    options.mode === 'pilot'
      ? pilotSample(questions, options.limit ?? 100)
      : questions.slice(0, options.limit ?? questions.length);

  await mkdir(options.out, { recursive: true });
  const file = join(options.out, 'observations.jsonl');
  const done = await readObservations(file);
  const seen = new Set(done.map((o) => `${o.id}|${o.model}|${o.pass}`));
  const guard = new BudgetGuard(options.budget);
  guard.add(done.reduce((sum, o) => sum + o.cost, 0));

  const auth = vertexAuth();
  const project =
    process.env.AYC_GCP_PROJECT?.trim() ||
    quotaProject(await auth.credentials());
  if (!project) throw new Error('Set AYC_GCP_PROJECT.');

  const jobs: Array<() => Promise<void>> = [];
  for (const question of targets)
    for (let pass = 0; pass < options.passes; pass += 1)
      for (const model of options.models) {
        if (seen.has(`${question.id}|${model}|${pass}`)) continue;
        jobs.push(async () => {
          if (guard.exhausted) return;
          const observation = await solveOnce(
            model,
            question,
            pass,
            question.stimulusId ? stimuli.get(question.stimulusId) : undefined,
            project,
            auth,
          );
          guard.add(observation.cost);
          done.push(observation);
          await appendFile(file, `${JSON.stringify(observation)}\n`);
        });
      }

  let cursor = 0;
  let failures = 0;
  await Promise.all(
    Array.from({ length: options.concurrency }, async () => {
      while (cursor < jobs.length && !guard.exhausted) {
        const job = jobs[cursor++]!;
        try {
          await job();
        } catch (error) {
          failures += 1;
          console.error(error instanceof Error ? error.message : String(error));
        }
      }
    }),
  );

  const stopped = guard.exhausted && cursor < jobs.length;
  const byId = new Map<string, Observation[]>();
  for (const o of done) byId.set(o.id, [...(byId.get(o.id) ?? []), o]);
  const verdicts = targets.map((q) => ({
    id: q.id,
    key: q.answer,
    stimulusId: q.stimulusId,
    ...classify(q.answer, byId.get(q.id) ?? []),
    answers: Object.fromEntries(
      (byId.get(q.id) ?? []).map((o) => [`${o.model}#${o.pass}`, o.answer]),
    ),
  }));
  const counts: Record<string, number> = {};
  for (const v of verdicts) counts[v.verdict] = (counts[v.verdict] ?? 0) + 1;
  const report: Record<string, unknown> = {
    createdAt: new Date().toISOString(),
    options: { ...options, out: undefined },
    items: targets.length,
    spentDollars: guard.spent,
    stoppedOnBudget: stopped,
    failures,
    counts,
  };

  if (options.mode === 'pilot') {
    const pilotItems: PilotItem[] = targets.map((q, index) => ({
      id: q.id,
      trueKey: q.answer,
      presentedKey: index % 2 === 0 ? corruptKey(q) : q.answer,
    }));
    report.pilot = summarizePilot(pilotItems, done, questions.length);
  }
  await writeFile(
    join(options.out, 'flags.json'),
    `${JSON.stringify(
      verdicts.filter((v) => v.verdict !== 'agree'),
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(options.out, 'report.json'),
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
    console.error(
      error instanceof Error ? error.message : 'Blind solve failed.',
    );
    process.exitCode = 1;
  });
}
