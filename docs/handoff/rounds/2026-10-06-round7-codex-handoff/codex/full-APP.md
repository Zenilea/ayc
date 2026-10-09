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
Workstream APP (round 7).
- R7-m4: apps/web/src/lib/grading/index.ts mockGrade (the dev stub around lines 140-162). Its summary always says "Add the rubric ideas your answer has not covered yet" even at full credit, and every row gets the same two feedback strings. Make the summary agree with the result (full credit, partial credit naming how many rubric points were earned, and no credit) and make each row's feedback name that row's criterion. Keep it a small deterministic stub. Unit tests for full, partial and zero credit.
- R7-m6: wrap every code line over 120 characters in tracked non-test .ts/.tsx/.mjs/.js files outside packages/content/src and packages/content/questions: apps/web/scripts/grader-eval.ts:101, bin/ayc.mjs:383, packages/content/bin/promote.ts:83, and any others the awk command below finds. Do not change behaviour.
  Measure: awk 'length>120{print FILENAME":"FNR}' $(git ls-files '*.ts' '*.tsx' '*.mjs' '*.js' | grep -v -e test -e spec -e questions/ -e packages/content/src/)
</task>

<scope>
Own: apps/web/src/lib/grading/**, apps/web/scripts/**, bin/ayc.mjs, packages/content/bin/promote.ts and their tests. Do not edit question content, packages/content/src, CHANGELOG.md or docs/decisions.md.
</scope>

<acceptance_criteria>
- mockGrade: summary text matches the score in all three cases; feedback differs per row and mentions the row's criterion; tests prove both.
- The awk command above prints nothing.
- All verification commands pass.
</acceptance_criteria>
