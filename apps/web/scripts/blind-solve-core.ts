import type { Question, Stimulus } from '@ayc/content';

export const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;

/** Dollars per million tokens. Third-party listings, not verified; thinking tokens bill as output. */
export const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.5-flash': { input: 1.5, output: 9 },
  'gemini-3.1-pro-preview': { input: 2, output: 12 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
};

export type Usage = { input: number; output: number; thinking: number };

export function costOf(model: string, usage: Usage): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price recorded for ${model}.`);
  return (
    (usage.input * price.input +
      (usage.output + usage.thinking) * price.output) /
    1_000_000
  );
}

export class BudgetGuard {
  private spentDollars = 0;
  constructor(readonly capDollars: number) {}
  get spent(): number {
    return this.spentDollars;
  }
  get exhausted(): boolean {
    return this.spentDollars >= this.capDollars;
  }
  add(dollars: number): void {
    this.spentDollars += dollars;
  }
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type McqQuestion = Extract<Question, { kind: 'mcq' }>;

export function isMcq(question: Question): question is McqQuestion {
  return question.kind === 'mcq';
}

export type Presented = {
  /** Original option keys in the order shown; position i is shown as OPTION_KEYS[i]. */
  order: string[];
  options: Array<{ shown: string; original: string; text: string }>;
};

/** Pass 0 keeps the authored order; later passes shuffle it, to expose position bias. */
export function presentOptions(
  question: McqQuestion,
  pass: number,
  seedSalt = '',
): Presented {
  const originals = question.options.map((option) => option.key);
  const order = [...originals];
  if (pass > 0) {
    const random = mulberry32(hash(`${seedSalt}${question.id}:${pass}`));
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
  }
  return {
    order,
    options: order.map((original, index) => ({
      shown: OPTION_KEYS[index]!,
      original,
      text: question.options.find((option) => option.key === original)!.text,
    })),
  };
}

export function buildPrompt(
  question: McqQuestion,
  presented: Presented,
  stimulus: Stimulus | undefined,
): string {
  const head = stimulus ? `${stimulus.title}\n${stimulus.body}\n\n` : '';
  const options = presented.options
    .map((option) => `${option.shown}. ${option.text}`)
    .join('\n');
  return [
    'Solve this AP-style multiple-choice question independently. Work it out, then answer.',
    'If the question depends on data, a table, a graph or an earlier part that the text above does not give, set "answerable" to false.',
    '',
    `${head}${question.stem}`,
    '',
    options,
    '',
    'Reply with JSON only: {"answerable": true|false, "answer": "A|B|C|D"}',
  ].join('\n');
}

export type SolveReply = { answerable: boolean; shown: string | null };

export function parseReply(text: string): SolveReply | null {
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    const answer =
      typeof value.answer === 'string'
        ? value.answer.trim().toUpperCase().slice(0, 1)
        : '';
    const shown = (OPTION_KEYS as readonly string[]).includes(answer)
      ? answer
      : null;
    return { answerable: value.answerable !== false, shown };
  } catch {
    return null;
  }
}

/** Maps the letter the model saw back to the option key in the bank. */
export function originalKey(
  presented: Presented,
  shown: string | null,
): string | null {
  if (!shown) return null;
  return (
    presented.options.find((option) => option.shown === shown)?.original ?? null
  );
}

export type Observation = {
  id: string;
  model: string;
  pass: number;
  /** Original option key the model chose, or null when it gave no usable answer. */
  answer: string | null;
  answerable: boolean;
  usage: Usage;
  cost: number;
};

export type Verdict =
  'agree' | 'disagree' | 'split' | 'unanswerable' | 'no-data';

export type Classification = {
  verdict: Verdict;
  /** Set when every usable answer chose the same key other than the bank's. */
  consensusAlternative?: string;
};

/**
 * agree: every answer matches the key. disagree: none does. split: some do.
 * unanswerable: at least half of the observations say the stem lacks needed data.
 */
export function classify(
  key: string,
  observations: Observation[],
): Classification {
  const usable = observations.filter((o) => o.answer !== null);
  if (observations.length === 0 || usable.length === 0)
    return { verdict: 'no-data' };
  const unanswerable = observations.filter((o) => !o.answerable).length;
  if (unanswerable * 2 >= observations.length)
    return { verdict: 'unanswerable' };
  const matching = usable.filter((o) => o.answer === key).length;
  if (matching === usable.length) return { verdict: 'agree' };
  if (matching > 0) return { verdict: 'split' };
  const alternatives = new Set(usable.map((o) => o.answer));
  return {
    verdict: 'disagree',
    consensusAlternative:
      alternatives.size === 1 ? [...alternatives][0]! : undefined,
  };
}

/** A deterministic wrong key for the pilot: never the true key. */
export function corruptKey(question: McqQuestion): string {
  const others = question.options
    .map((option) => option.key)
    .filter((key) => key !== question.answer);
  return others[hash(question.id) % others.length]!;
}

export type PilotItem = { id: string; trueKey: string; presentedKey: string };

export type PilotSummary = {
  corrupted: number;
  caught: number;
  catchRate: number;
  clean: number;
  falseFlags: number;
  falseFlagRate: number;
  pilotCost: number;
  projectedFullBankCost: number;
  passed: boolean;
};

/** Catch means the blind solves did not unanimously agree with the key shown. */
export function summarizePilot(
  items: PilotItem[],
  observations: Observation[],
  bankSize: number,
): PilotSummary {
  let corrupted = 0;
  let caught = 0;
  let clean = 0;
  let falseFlags = 0;
  for (const item of items) {
    const verdict = classify(
      item.presentedKey,
      observations.filter((o) => o.id === item.id),
    ).verdict;
    const flagged = verdict !== 'agree';
    if (item.presentedKey !== item.trueKey) {
      corrupted += 1;
      if (flagged) caught += 1;
    } else {
      clean += 1;
      if (flagged) falseFlags += 1;
    }
  }
  const pilotCost = observations.reduce((sum, o) => sum + o.cost, 0);
  const catchRate = corrupted ? caught / corrupted : 0;
  const projectedFullBankCost = items.length
    ? (pilotCost / items.length) * bankSize
    : 0;
  return {
    corrupted,
    caught,
    catchRate,
    clean,
    falseFlags,
    falseFlagRate: clean ? falseFlags / clean : 0,
    pilotCost,
    projectedFullBankCost,
    passed: catchRate >= 0.5,
  };
}

export type FrqQuestion = Extract<Question, { kind: 'frq' }>;

export function isFrq(question: Question): question is FrqQuestion {
  return question.kind === 'frq';
}

export function buildFrqSolvePrompt(question: FrqQuestion): string {
  return [
    'Answer this AP free-response question completely, as an excellent student would.',
    'Label each part, state every result or claim the part asks for, and give the reasoning that supports it.',
    '',
    question.stem,
  ].join('\n');
}

export type FrqObservation = {
  id: string;
  solver: string;
  /** Points awarded per rubric criterion to the solver's answer, in rubric order. */
  awarded: number[];
  max: number[];
  answer: string;
  cost: number;
};

/** Rubric rows (1-based) on which an independent strong answer lost points. */
export function lostRows(observation: FrqObservation): number[] {
  return observation.max.flatMap((max, index) =>
    (observation.awarded[index] ?? 0) < max ? [index + 1] : [],
  );
}

/** Archived Vertex scripts bill the owner's Google Cloud account only when asked. */
export const VERTEX_SPEND_FLAG = '--allow-vertex-spend';

export function assertVertexSpendAllowed(argv: readonly string[]): void {
  if (!argv.includes(VERTEX_SPEND_FLAG))
    throw new Error(
      `This archived script bills Vertex AI. Pass ${VERTEX_SPEND_FLAG} to run it.`,
    );
}

/** gradeFrq reports no token usage, so each grade attempt is billed at this estimate. */
export const GRADE_COST_ESTIMATE = 0.01;

export type FrqCheckOutcome =
  | { ok: true; observation: FrqObservation }
  | { ok: false; id: string; cost: number; error: unknown };

/**
 * Solves one FRQ and grades the answer, adding every dollar spent to the guard as
 * soon as it is known. A solve that succeeds is billed even if grading then fails,
 * so the budget cannot be overrun by failures that already cost money.
 */
export async function checkFrq(
  question: FrqQuestion,
  solver: string,
  guard: BudgetGuard,
  calls: {
    solve: () => Promise<{ text: string; usage: Usage }>;
    grade: (answer: string) => Promise<{
      criteria: Array<{ awarded: number; max: number }>;
    }>;
  },
): Promise<FrqCheckOutcome> {
  let cost = 0;
  try {
    const { text, usage } = await calls.solve();
    const solveCost = costOf(solver, usage);
    cost += solveCost;
    guard.add(solveCost);
    cost += GRADE_COST_ESTIMATE;
    guard.add(GRADE_COST_ESTIMATE);
    const grade = await calls.grade(text);
    return {
      ok: true,
      observation: {
        id: question.id,
        solver,
        awarded: grade.criteria.map((c) => c.awarded),
        max: grade.criteria.map((c) => c.max),
        answer: text,
        cost,
      },
    };
  } catch (error) {
    return { ok: false, id: question.id, cost, error };
  }
}
