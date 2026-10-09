<repo_conventions>
- AYC: pnpm monorepo. apps/web is Next.js 16 App Router + React 19 + Tailwind v4 under apps/web/src (routes under src/app, e.g. /c/[course], /c/[course]/u/[unit]/t/[topic]/practice, /me, /review, /tutor). packages/db is Drizzle on PGlite (migrations in packages/db/migrations with a drizzle meta/_journal.json; idx and timestamps must stay monotonic); packages/content holds course/unit/topic YAML and question JSON (schema in packages/content/src/schema.ts; units carry examWeight strings like "8-11%"; course.yaml carries exam {date, session, sourceUrl}).
- Before any pnpm command: export PATH="$HOME/.local/node-v22.23.2/bin:$PATH". Build @ayc/db and @ayc/tutor-bridge before web checks: pnpm --filter @ayc/db build && pnpm --filter @ayc/tutor-bridge build.
- Identity: `identity(request?)` from apps/web/src/lib/auth.ts (async). Every route handler checks `isAuthorized(request)`. The request gate is apps/web/src/proxy.ts: every /api write must be JSON (`content-type: application/json`), so client fetches must send that header.
- Answers: never send an MCQ key, rationale or FRQ rubric to the browser before an attempt is saved. Correctness is computed on the server from the bank; reveals come back in the save response. Record answers only through `recordAnswer` in apps/web/src/lib/attempts.ts (it validates against the bank, updates progress and schedules review cards).
- Visual rules (enforced by python3 scripts/check-visual-patterns.py; read docs/design/tokens.md and docs/design/components.md first): no gradients, no gradient text, no emojis in headings, no colored left-bordered cards, no glass-morphism, no badge above the headline, no icon library, no fade-in on scroll, no opacity-fade hover, no en dashes in UI copy, no serif, no spaced-out text, no grain. Light mode only. Reuse existing components (AppShell, EmptyState, ProgressRing, ui/*) and the existing type scale and spacing.
- Copy: plain, warm, specific, no buzzwords, no shaming.
- e2e: Playwright specs in apps/web/e2e, each with `test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': '<spec-name>@e2e.test' } })` so every spec has its own user; use the `saveAfter` helper in e2e/helpers.ts when a test reads back something it just saved. Dev server is port 8795; never use port 8790 (production).
- Unit tests: vitest; the data dir is forced to memory by vitest.config.ts.
- No new dependencies. Do not edit CHANGELOG.md, docs/decisions.md, or package versions; the supervisor writes those.
</repo_conventions>
<review_context>
A harsh independent review (round 7) of this repo is at /tmp/ayc-review/round7.md. Read it first; it is the source of truth for finding IDs (R7-B1, R7-M1, R7-m1 and so on), evidence and the expected fix. Earlier rounds (/tmp/ayc-review/round6.md, round5.md) are background only. You own ONE workstream (below). Other Codex workers fix other workstreams in parallel in separate worktrees, so stay inside your file ownership; when a finding needs a change in a file you do not own, make the smallest possible edit there and say so in your report.
The goal is that the next harsh review scores every dimension at least 9/10, so fix things properly: production quality, small named functions and components (no file over about 400 lines, no code line over 120 characters except long string literals), real tests for every behaviour you change, never weaken an existing test or check. Prettier is enforced (`pnpm format` before committing).
The student sits these exams in May 2027, so exam formats must match the College Board May 2027 formats exactly; /tmp/ayc-codex/r7/exam-format.md is the verified source (the supervisor checked AP Central on 2026-10-06).
Design rules (deliberate; never violate): no gradients or gradient text, no emojis in headings, no colored left-border cards, no glass-morphism, no badge or pill above a headline, no icon library, no fade-in on scroll, no opacity-fade hover, no en or em dashes in UI copy, no serif, no letter-spaced or uppercase eyebrow text, no grain, light mode only. Use the tokens in docs/design/tokens.md and the primitives in apps/web/src/components/ui.
Rules: (1) commit your work before you finish; `git status` must be clean and your report must give the commit hashes; (2) in e2e use stable selectors: roles with exact names scoped to a named region, pick multiple-choice options by their stored key (radio value), never match content prose; wait on responses with `saveAfter`, never on fixed timeouts; (3) wait for hydration with `gotoReady`/`reloadReady` in apps/web/e2e/helpers.ts, never retry clicks; (4) keep explanatory comments that say why.
</review_context>

<verification_loop>
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
pnpm --filter @ayc/db build && pnpm --filter @ayc/tutor-bridge build
pnpm format:check; pnpm lint; pnpm typecheck
pnpm --filter @ayc/db test; pnpm --filter @ayc/content test; pnpm --filter @ayc/web test
node --import tsx packages/content/bin/content-check.ts (from packages/content if needed)
python3 scripts/check-visual-patterns.py; git diff --check
Playwright: your sandbox probably cannot bind ports; if it cannot, say so and the supervisor runs e2e. Never run `next build` as a required step, and never use port 8790.
Confirm by inspection that no 'use client' file imports (directly or transitively) @ayc/db, @ayc/content, node:*, '@/lib/auth' or server-only modules.
</verification_loop>

<action_safety>
Work only in this worktree. Commit as one or more commits (do not amend, do not push). Preserve unrelated code. No destructive git commands. No new dependencies (the lockfile must not change). Do not edit CHANGELOG.md, docs/decisions.md or package versions. Never touch port 8790.
Migrations: 0000-0017 exist on main. No workstream adds or edits a migration this round (committed migrations are never edited, decision 66).
</action_safety>

<output_contract>
Report: findings fixed (by ID), findings not fixed and why, commits, changed files, each verification command with its result line, remaining risks.
</output_contract>
<content_rules>
- Read /tmp/ayc-review/round7.md, /tmp/ayc-codex/r7/exam-format.md and /tmp/ayc-codex/r7/content-contract.md first.
- content:check enforces rules 1-23 today (packages/content/src/*rules*.ts); run it from packages/content with `node --import tsx bin/content-check.ts` and keep your course at zero findings. A parallel CHECK worker is adding the round 7 rules listed below; they will run on your branch after merge, so write to them now.
- Five rounds of review rejected this content because workers satisfied a checker by rewording one template into another (synonym swaps, noun swaps, pasting stimulus or table words into a frame, reordering clauses). That is the defect, not a fix. If a group of items, rationales or notes could have been produced by filling slots in one sentence frame, rewrite each one from what that specific item asks. Before you commit a unit, read your rewritten text side by side and ask whether a reviewer could name the frame; if so, rewrite again.
- Quality bar: every item reads like a released College Board item of its type. Every MCQ has exactly one defensible answer; distractors are misconceptions a real student holds, never absurd or joke choices, never padded. Every stem defines what it uses and does not give away a later part's answer.
- Rationales: "Correct: " / "Not quite: " prefixes stay. Each rationale explains why THAT option is right or wrong for THIS item, in its own words. For a computed distractor, name the exact slip that produces that value, and check the arithmetic with python3 (show the check in your report). Never boilerplate ("This choice ...", "the study did not measure overall well-being", "the outcome used to compare participants or conditions") and never paste the option text back as its rationale.
- Scoring notes (the grader shows them to the model as "Acceptable examples" and "Unacceptable examples" of student answers; see apps/web/src/lib/grading/index.ts) are verbatim examples of what a student writes on the answer sheet: sentences, worked lines, numbers with units.
  - Never narrate ("I used ...", "I wrote ...", "My answer ...", "I expect ..."), never address the grader, never start with a lowercase letter, never a fragment.
  - An UNACCEPTABLE note holds only the wrong student answer. It never contains the correct answer, a correction ("the correct value is", "should be", "instead"), a second sentence that states the right idea, or a reason clause after a semicolon. The error must be visible in the answer itself.
  - An unacceptable note must really fail its criterion. Never list a correct answer to a different part, or a correct but differently worded answer, as unacceptable (biology-2.5-q10 row 2, psychology-5.3-q10 row 2 are examples of this defect).
  - An ACCEPTABLE note earns the point and is phrased differently from the criterion, never the criterion verbatim or lightly reworded (psychology-5.3-q10 row 4).
  - Notes are written for their own item; never copy a note from another item (biology-7.6-q10 row 1).
- Round 7 rules the CHECK worker is adding (thresholds may be calibrated): a shared 5-word phrase in the rationales of 8 or more MCQs of a course; option sets or stem sequences that match after nouns and numbers are replaced by slots; a note opening with a first-person pronoun; a note opening (first two words) shared by more than 10% of a course's notes; an unacceptable note with correction words or a later clause that restates the criterion; a note starting lowercase; a stimulus table header with units pasted verbatim into a stem, option or rationale (biology "Glucose released (µmol) is the recorded outcome").
- Keep the existing style rules: parallel options, KaTeX in `$...$`, the longest option is the key in at most 25% of items, stimulus-linked items genuinely need the stimulus and stems do not restate it.
- Never change an answer key unless it is wrong; list every key you change. New items use the next free qNN id in the topic file they assess; new stimuli continue `<course>-sNN`.
- Commit unit by unit (one commit per unit or per two units) so partial progress is never lost; do not stop until every item in your scope is done. If you run short of time, say exactly which units are done.
</content_rules>
<scope>
You own only the files listed in your task under packages/content/questions/biology/. Do not edit code, schemas, course.yaml, content-check, other courses, or topic files owned by another worker of your course. If an existing check fails because of something outside your scope, report it rather than working around it.
</scope>
<task>
Workstream Qbio-sets (round 7), course biology. You own the multiple-choice items and packages/content/questions/biology/stimuli.json. The FRQs in the same topic files belong to Qbio-frq; do not edit any item whose kind is "frq".
- R7-B1 (blocker, third round running): 22 of 40 Biology stimuli carry the same three set items (q01 what was varied; q02 the endpoint difference with doubled, reversed and halved distractors; q03 interpreting the SD intervals with the same four option frames) and noun-swapped rationale clauses (quoted in the review). Rebuild every stimulus set so its items ask what THAT experiment uniquely supports, across the AP Biology science practices (concept explanation, visual representations, questions and methods, representing and describing data, statistical tests and data analysis, argumentation): predicting a result under a new condition, choosing the right control, justifying a claim with a specific value, identifying a confound in this design, explaining the mechanism behind this trend, choosing the graph type, applying a chi-square or SE comparison where the design calls for it. No two sets share a question sequence, and no question type (for example "identify the independent variable" or "compute the difference between two endpoints") appears in more than 4 sets. Distractors must be misconceptions about this experiment, not arithmetic perturbations of the key.
- Item defects: biology-1.3-q01 ("four experimental conditions" but s15 has 5 rows), biology-1.6-q03 (rationale says SD while s18 and option A use SE), biology-1.3-q03 (key restates the stem), capitalised table headers pasted mid-sentence ("Glucose released (µmol) is the recorded outcome"), biology-8.7-q03 (the key is still the only full phrase), biology-7.1-q04 (absurd option C; option A's rationale pastes the option text), biology-4.3-q05 (absurd option D "Second messengers are converted into amino acids"), biology-2.1-q10 is an FRQ (leave it to Qbio-frq), biology-2.2-q03 (options B and C are statements, not shapes), biology-2.5-q04 (key ignores the plateau; A and C near-duplicates; the stimulus is not needed).
- Then read every Biology MCQ rationale once and rewrite any that is generic, pasted from its option, or wrong.
</task>
<acceptance>
content:check on biology passes with zero findings; report the longest-option key share (at most 25%), the full mocks supported (at least the current 6), and for five rebuilt sets the new question sequence so the supervisor can see they differ.
</acceptance>
