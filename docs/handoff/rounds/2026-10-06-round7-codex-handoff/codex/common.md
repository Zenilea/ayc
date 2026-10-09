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
