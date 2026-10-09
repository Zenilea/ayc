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
<task>
Workstream CHECK (round 7). The round 7 review (R7-M3, with evidence in R7-B1, R7-B2, R7-M1) shows content workers passed rules 16-23 by rewording the templates; the rules catch only the old wording. Generalise them so a reworded template is still caught, with regression fixtures copied from the CURRENT main content items named below (copy the minimal JSON into fixture files; every fixture must fire). Thresholds go in CONTENT_QUALITY_THRESHOLDS. Keep modules under about 400 lines; split into focused modules beside the existing rule files.

A. Shared "frame skeleton" helper (one helper reused by B-D; reuse rule 12's tokenizer): for a course and a field kind (stem, option, rationale, note), compute each token's document frequency over that field's texts in the course. Frame tokens are those at or above a calibrated frequency (start near 2%); digits and every other token (nouns, table headers, names, numbers) become one slot `_`, consecutive slots collapsing. The skeleton is the frame-token sequence with slots.
B. rule 21 generalised plus a phrase rule: (i) an option-rationale skeleton (after removing the "Correct: " / "Not quite: " prefix) of 5 or more frame tokens shared by 3 or more MCQs of a course; (ii) any normalised 5-word sequence (lowercase, digits as #) that appears in the rationales of 8 or more distinct MCQs of a course, ignoring sequences that also appear in the stems of 8 or more MCQs of that course (domain vocabulary such as "the fundamental theorem of calculus" is not template phrasing). Fixtures that must fire: Biology "Replicate scatter affects confidence in ...; it does not erase ...", "The SDs summarize spread around the group means for ...", "The assigned levels of ... define the groups, and ... is the recorded outcome", "This doubles the endpoint difference for ...", "This reverses the subtraction order"; Psychology "The recorded outcome was ...; the study did not measure overall well-being" (psychology-1.4-q13 B, 2.3-q16 A, 2.6-q14 A) and "the outcome used to compare participants or conditions"; Calculus BC "This choice ..." rationales in units 6-10.
C. rule 20 generalised: compare option sets by option skeleton (order-insensitive), so the Biology q03 frames ("Each SD gives the exact minimum and maximum ...", "Different means prove the treatment caused ...", "Replicate variation makes comparisons ... invalid") fire across the 22 sets, still ignoring short sets such as "It increases / It decreases / It stays the same".
D. rule 12 set-sequence generalised: compare the ordered stem skeletons of each stimulus set's items, so the Biology q01-q03 triad (what was varied / endpoint difference / interpreting the SD intervals) fires across the 22 sets named in R7-B1.
E. note openings (rule 17 generalised): (i) a scoring note whose first word is a first-person pronoun (I, my, me, we, our) is a finding everywhere: notes are student work, not narration; (ii) a note opening of two normalised words (strip a light suffix: -s, -ed, -ing) shared by more than 10% of a course's notes, with at least 10 notes, is a finding. Fixtures: physics-1 and calculus-bc unacceptable notes ("I use ...", "I used ...", "I substituted ...") and the 13 Biology "I expect ..." acceptable notes.
F. new rule note-correction: an unacceptable note that contains correction language ("correct", "should", "instead", "actually", "the right") or a later sentence or semicolon clause whose token Jaccard with the row's criterion or with any acceptable note of the row is 0.5 or more. Fixtures: biology-8.3-q10 row 3, biology-7.6-q10 rows 3-4, physics-1-5.3-q09 note 2 ("...; the force is only 0.45 m from the hinge"). Report how many notes fire per course.
G. new rule note-case: a scoring note that starts with a lowercase letter (not math, a variable or a unit symbol) is a finding (31 Psychology notes; psychology-3.5-q10 row 4).
H. new rule header-paste: a stimulus table header that carries a unit in parentheses (for example "Glucose released (µmol)") appearing verbatim in a stem, option or rationale of an item linked to that stimulus is a finding.
I. rule 16 calibration: psychology-5.3-q10 row 4 has an acceptable note equal to the criterion and an unacceptable note that is a perturbed criterion, yet rule 16 reports 0. Find why (stem-word stripping is a likely cause) and fix it so both fire, without new false positives.
J. Psychology stimuli all open "A practice summary of a fictional ..." on purpose (a required disclosure; find the decision in docs/decisions.md). If the stimulus-frame rule ignores it, keep that exemption explicit as a named constant with a comment citing the decision; if not, add it the same way.
K. Long lines: wrap the lines over 120 characters in packages/content/src/content-pattern-rules.ts:123 and stimulus-quality-rules.ts:65, 83, 243, 289, 335 (split long strings into named constants or concatenations).
</task>

<scope>
Own: packages/content/src rule modules, content-quality-config.ts, their tests and fixtures, packages/content/bin/content-check.ts. Do not edit question or stimulus content.
</scope>

<acceptance_criteria>
- Every new or generalised rule has positive and negative unit tests and regression fixtures copied from the real items named above; they fire.
- content:check prints the findings in the existing format and fails when any exist.
- Report a table of findings per course for each new or generalised rule on the current main content, then for each rule and course up to 3 example findings, and list any finding you believe is a false positive with why. On your branch content:check may fail only because of the round 7 rules.
- No code line over 120 characters in files you own.
</acceptance_criteria>
