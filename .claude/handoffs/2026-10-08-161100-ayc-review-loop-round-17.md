# Handoff: AYC PLAN-0001 W-001 review loop, after round 16

## Session Metadata
- Created: 2026-10-08 16:10 EDT
- Project: `/Users/adhitya/Projects/ayc` (git repo; worktrees in `/Users/adhitya/Projects/ayc-wt/`)
- Branch: `main` at `dbdf902d`, pushed, CI green (run 37835195625)
- Session duration: multi-session; this run covered rounds 13 to 16 of the review loop
- Continues from: `docs/handoff/rounds/2026-10-07-session-handoff-rounds-10-13.md` (round 12 snapshot, moved from `~/Projects/ayc-wt/HANDOFF.md` on 2026-10-08) (`/tmp/ayc-codex/r12/codex-handoff.md` was deleted in the 2026-10-08 disk cleanup)

## Current State Summary

PLAN-0001 W-001 ("review loop closes at 9 or more on every dimension") is still `in_progress`. The round-12 sweep branches are merged to `main` with all gates green, the bank now passes `content:check` with **0 enforcing and 0 advisory findings** in all four courses, and four independent 30-item random samples have come back with 0 clear defects. Three consecutive harsh review rounds (14, 15, 16) each surfaced real defects, all of which were fixed rather than argued away. The loop has **not** converged: the reviewer holds most dimensions at 8 for want of fresh evidence, and **AI tutor and grading is capped at 6 because the live grader eval cannot run while Vertex AI returns HTTP 403** - an owner-side block no code change can fix.

## Codebase Understanding

### Architecture Overview

`pnpm` monorepo, four packages:
- **`packages/content`** - the question bank as JSON under `questions/<course>/` plus `src/`, one module per `content:check` rule family. `bin/content-check.ts` runs ~60 enforcing rules and exits non-zero on any enforcing finding. Most of the work happened here.
- **`apps/web`** - Next 16 / React 19 / Tailwind v4. Mock-exam assembly lives in `src/lib/mock-exam.ts`; the recall-ordering policy was extracted to `src/lib/mock-exam-recall.ts`.
- **`packages/db`** - Drizzle/PGlite. Untouched this session.
- **`apps/tutor-bridge`** - thin ChatGPT proxy. Untouched this session.

Bank shape: 4 courses, 31 units, 249 topics, **2872 items** (684 biology, 1212 calculus-bc, 494 physics-1, 482 psychology). Free-response items split into **exam FRQs** (declare a College Board `frqType`, fill mock slots) and **Short-answer practice** (untyped, ~81% of FRQs) per decision 71.

### Critical Files

| File | Purpose | Relevance |
|------|---------|-----------|
| `packages/content/bin/content-check.ts` | Rule registry + exit code | Any new rule must be registered here *and* in `src/content-quality-config.ts` |
| `packages/content/src/content-quality-config.ts` | `ContentQualityRule` union | Adding a rule slug requires both files |
| `packages/content/src/string-whitespace-rules.ts` | Trim/control-char rule, now also interior double-space | Guards the deleted-math damage class |
| `packages/content/src/rubric-part-label-rules.ts` | New: criterion label must exist in stem | Guards a real rubric/grader failure |
| `packages/content/questions/psychology/stimuli.json` | `psychology-s28` | Shared by 4 items; shortened to stop giving away `3.7-q16`'s key |
| `apps/web/src/lib/mock-exam.ts` | `unseenFirst` / `orderDiscrete` / `pickMcqPart` | Selection-priority ordering, not display order |
| `apps/web/src/components/Breadcrumbs.tsx` | Shared breadcrumb | axe `target-size` fix (44px crumb targets) |
| `apps/web/e2e/accessibility-helpers.ts` | axe harness, `WCAG_TAGS` | Where the target-size diagnosis came from |
| `apps/web/scripts/grader-eval-fixtures/golden.json` | Golden set for grader eval | Was stale; refreshed |
| `docs/plans/0001-review-loop-then-bank-queue-score.md` | PLAN-0001, W-001 evidence | The durable record for this work |
| `docs/tutor.md` | Tutor + grader-eval record | Records the Vertex 403 honestly |

### Key Patterns Discovered

- **Rule registration is two-place.** `src/content-quality-config.ts` (union type) *and* `bin/content-check.ts` (the `qualityRuleNames` array). Miss either and the rule silently never runs.
- **Item files are a bare top-level JSON array**, not `{questions: [...]}`. `courses/<slug>/course.yaml` plus `courses/<slug>/units/`. An earlier README I wrote got this wrong; the reviewer caught it.
- **Rationales must lead with the subject matter of the slip**, never open with "This <verb>" (decisions 69-72).
- **A verifier is a blind-solve agent**: solve every MCQ before reading the key, then judge against 12 defect classes. Convergence = no clear failure and no objective defect (wrong key, computation, rationale, option form, data realism). Subjective-only flags get logged, not looped.
- **`prettier` is a no-op on `packages/content/questions`** (it is in `.prettierignore`). Write JSON with `json.dump(..., indent=2, ensure_ascii=False)` plus a trailing newline; that *is* the on-disk convention.
- **Verifying a "the model deleted my math" claim requires the tool's own message.** `axe-summary.json` deliberately drops `node.any[].message`; temporarily logging it is what turned a guess into the real cause.

## Work Completed

### Tasks Finished

- [x] Merged `r12-Sphys`, `r12-Scalc-a`, `r12-Scalc-b`, `r12-Sbio`, `r12-Spsy` and `r13-code` through a fresh `r13-int`, conflict-free, gated, fast-forwarded to `main`.
- [x] Fixed the `rationale-phrase-frame` regression the sweep introduced (3 clusters of 4-word frames across 24 calculus rationales), then discovered my own rewrites created a *new* frame (`"the question asks for"`, 9 MCQs) and fixed that too.
- [x] Verifier re-check of all 437 changed items: 6 clear + 44 objective-class defects, all fixed in two supervised passes.
- [x] Four 30-item random samples per course (seed 20261007): final result **0 clear in every course**.
- [x] Cleared every remaining advisory and promoted `near-duplicate-option`, `unacceptable-close-to-acceptable`, `giveaway` to enforcing, so `content:check` reports 0/0.
- [x] Repaired **37 strings damaged by a deleted inline math segment** (35 physics rationales + 2 stems) and added an enforcing interior-double-space rule with bidirectional regression tests.
- [x] Added enforcing `rubric-part-labels` rule; fixed the real `biology-1.1-q09` regression it found and its own false positive on nested `(b)(i)` labels.
- [x] Diagnosed and fixed the axe `target-size` failure on the mock exam report (breadcrumb crumbs).
- [x] Extracted `unseenFirst` so both `pickMcqPart` phases and the DiscretePicker fallback share one ordering helper; added application-stem holdouts for `isRecallStem`.
- [x] Refreshed the stale `golden.json` grader fixture (13 `expectedPoints` count mismatches).
- [x] Corrected `packages/content/README.md` (wrong layout) and `docs/tutor.md` (records the 403 and that no fresh eval exists).
- [x] Updated PLAN-0001 W-001 evidence and the vault `AYC Log.md`.

### Files Modified

| File | Changes | Rationale |
|------|---------|-----------|
| `packages/content/questions/**/*.json` | 442+ items touched across the merge and four fix passes | Sweep fixes, verifier findings, sample findings, damage repair |
| `packages/content/src/{structural-content-rules,mcq-item-rules,scoring-note-integrity-rules}.ts` | 3 rules set `advisory: false` | Bank is clean, so promote them |
| `packages/content/src/string-whitespace-rules.ts` | Reject interior `[ \t]{2,}` | Fingerprint of a deleted math segment |
| `packages/content/src/rubric-part-label-rules.ts` | **New** rule plus wiring and test | Catches criteria pointing at non-existent parts |
| `packages/content/test/*.test.ts` | 169 to 178 tests | Promotion expectations plus new regressions |
| `apps/web/src/lib/mock-exam.ts` | `unseenFirst` extracted; doc comment corrected | R14/R15 modularity finding; comment overstated the guarantee |
| `apps/web/src/components/Breadcrumbs.tsx` | `min-w-11`, label in `truncate` span | axe target-size |
| `apps/web/src/lib/mock-exam-recall.test.ts` | Bank-style holdouts, corrected comments | R15 mis-attribution |
| `apps/web/scripts/grader-eval-fixtures/golden.json` | 13 `expectedPoints` refreshed | Fixture had drifted from the bank |
| `docs/tutor.md`, `docs/plans/0001-*.md`, `packages/content/README.md` | Evidence plus honest eval status | Required by W-001 acceptance |

### Decisions Made

| Decision | Options Considered | Rationale |
|----------|-------------------|-----------|
| Zen models stand in for Opus in the harsh review | Claude Opus (unavailable), zen substitute | Owner approved 2026-10-07, with the substitution labelled in every record rather than presented as an Opus pass |
| Promote 3 advisory rules to enforcing | Leave advisory, promote | Bank reports 0 for all three; the reviewer had flagged advisory status as letting defects pass. Safe *because* the counts are 0 |
| No blanket "recompute distractor from named slip" rule | Add it, or add a targeted regression test | A prototype flagged 828 sites, nearly all legitimate. Too noisy to enforce, so added a precise regression test for the real defect class instead |
| Restore damaged rationales by hand, not by script | Bulk regex, curated rewrite | The 37 sites needed real physics to restore correctly; a regex would have produced confident nonsense |
| Split `biology-1.1-q09` stem (c) into (c)/(d) | Relabel the criterion back to (c) | The 4th criterion is a genuine second demand; the stem was under-specified, not the rubric over-labelled |

## Pending Work

### Immediate Next Steps

1. **Get the Vertex 403 resolved, then run the live grader eval.** This is the single thing blocking an honest 9 on AI tutor and grading. From `~/Projects/ayc-wt/r13-int/packages/content`: `AYC_GRADER_PROVIDER=gemini AYC_GCP_PROJECT=claude-code-507316 node --import tsx ../../apps/web/scripts/grader-eval.ts`. Record the real number in `docs/tutor.md` with its commit hash, replacing the "could not run" note rather than appending to it.
2. **Run a review round with tool access.** Rounds 14-16 were partly crippled: R16 could not run `shell` at all, so its gate claims were unverified and it explicitly declined to re-score UI/a11y/perf. A round with working shell plus Playwright, using the protocol in `~/.config/opencode/AGENTS.md` (worktree + CDP: DOM tree, `Runtime.exceptionThrown`, `Network.responseReceived`), is what can honestly move Security, Performance, Accessibility, UI visual quality, UI design, Navigation/IA, Mobile and Feature completeness off 8.
3. **Decide whether untyped FRQs get typed.** ~81% of FRQs are Short-answer practice, and R15/R16 both held Exam fidelity at 8 partly for this. Either type the subset that genuinely matches May 2027 formats, or formally accept the split in an ADR so it stops being a standing deduction.
4. **Confirm the College Board Physics 1 FRQ point values.** R15 flagged `courses/physics-1/course.yaml:24`, which itself says "AP Central lists types but not points". Either verify from the 2027 scoring guidelines or record the assumption in an ADR.

### Blockers/Open Questions

- [ ] **Blocker: Vertex AI returns HTTP 403** ("Request rejected in accordance with our terms of use and policies") for project `claude-code-507316`, failing since about 21:30 EDT 2026-10-06. Needs owner action on the GCP account; nothing in this repo can substitute.
- [ ] **Blocker: no Claude Opus/Sonnet reachable** from this session. Zen models substituted and labelled. Needs a Claude Code session for an authoritative review, if the owner wants one.
- [ ] Question: is the "zen models substituted for Opus" arrangement acceptable for W-001's Acceptance clause, or must a real Opus pass close it? The owner approved the substitution but the Acceptance text still names Opus.
- [ ] Question: axe `target-size` on the mock-exam report was **intermittent** - it failed 5 consecutive local runs, then passed 6 straight (including 3/3 isolated accessibility runs and 2 full 97/97 e2e runs). The cause was "partially obscured, 56.6px by 11px", i.e. a sticky or overlapping element, not only the crumb width. The `min-w-11` fix is a genuine improvement but I have **not** proven it removed the intermittent overlap. Needs a deliberate reproduction attempt at the scroll positions that trigger it.

### Deferred Items

- Phases A/B/C of PLAN-0001 (W-002..W-011) - deferred until W-001 closes, per the owner's "one phase at a time" instruction.
- W-012 - blocked on the owner adding PDFs to `Courses/`.
- ~81% of FRQs left untyped - see Immediate Next Steps #3.
- Deploy, tag, production (`~/Projects/ayc-deploy`, port 8790) - needs fresh owner approval; nothing was deployed.

## Context for Resuming Agent

### Important Context

- **The acceptance criterion is "every dimension 9 or more" and it is not met.** Do not read "PASS (conditional)" in a review as convergence. R15 was BLOCK on 3 real defects; R16 was PASS only because those had already been fixed.
- **Verify subagent claims yourself.** Several fixers reported success and three were wrong. The reviewer found: a README describing a non-existent file layout, a test named for a guarantee its rule does not make, fixture comments claiming false provenance, and a doc comment promising a display guarantee that `shuffleMcqQuestionUnits` destroys. Diff-verify every claim.
- **`content:check` exit code is the gate, and the advisory lists are now also 0.** If a future change makes a rule fire, that is a real regression, not noise.
- **Zen subagents are good at mechanical, well-specified fixes and bad at anything needing invented content.** One grep-and-fix pass invented `biology-3.3-q13`'s absorption fractions into the *stem* because the shared stimulus was off-limits - a defensible choice, but it needed supervisor reasoning.
- **Two of my own edits were regressions the review caught:** `biology-1.1-q09` (a "(d)" criterion label with no "(d)" part) and the `rationale-phrase-frame` clusters where fixing 24 rationales created a 9-MCQ frame. Both are now guarded by enforcing rules.
- **The clock note in the prior handoff was real:** those "13:20" timestamps were about an hour ahead of the system clock. Always verify with `date`.

### Assumptions Made

- Untyped FRQs are **not** a defect for failing to match a May 2027 point total (decision 71). Two verifier passes got this wrong and reported about 14 false "clear" defects, so verifier prompts must state the rule explicitly.
- The item bank is the source of truth; `golden.json` is a fixture that drifts from it and must be regenerated, not hand-patched, when rubrics change.
- Zen models are an acceptable reviewer substitute for *iteration* but not for the final Acceptance sign-off.
- "Clear" and "objective defect" per decision 72 are the convergence bar; subjective-only flags are logged, not looped.

### Potential Gotchas

- A regex using `\s{2,}` matches legitimate `\n\n` in stimulus bodies. Use `[ \t]{2,}` - this bit me and produced 123 phantom violations.
- `prettier --write` silently does nothing under `packages/content/questions`. Format JSON by hand to the repo convention.
- `question.rubric` is an always-array type; an `Array.isArray` fallback narrows to `never` and fails typecheck.
- `pnpm e2e` requires `pnpm build` to have run first, because the Playwright `webServer` starts the standalone server. A missing `.next/standalone/.../server.js` is a build-order symptom, not a test failure.
- `pnpm test` does not build the web app; run `pnpm build` separately before e2e.
- Playwright must run alone - it binds a fixed port and this repo has a lock convention for it.
- All round worktrees and their branches were removed on 2026-10-08 (disk cleanup); only `main` remains. Remove each round's worktrees once it merges.

## Environment State

### Tools/Services Used

- Node 22.23.2 and pnpm 12.8.1 at `$HOME/.local/node-v22.23.2/bin` - must be prepended to PATH.
- `gh` CLI authenticated; CI inspected with `gh run list -L N` and `gh run view <id> --log-failed`.
- Google ADC present at `~/.config/gcloud/application_default_credentials.json` (`authorized_user`, quota project `claude-code-507316`) - **present but currently 403 on model calls.**

### Active Processes

None. All sweep jobs (`Sphys`, `Scalc-a`, `Scalc-b`) finished and their worktrees are clean. No dev servers or watchers running.

### Environment Variables

- `AYC_GRADER_PROVIDER=gemini` - select the real grader for `grader-eval.ts`.
- `AYC_GCP_PROJECT=claude-code-507316` - **required**; without it the grader falls back and the eval errors "upstream".
- `AYC_GRADER_EVAL_MIN_EXACT` - exact-match threshold, default 0.85.
- `AYC_GEMINI_MODEL` / `AYC_GRADER_MODEL` - must be one of the allowlisted Gemini models.

No secrets are recorded in this document.

## Related Resources

- `docs/plans/0001-review-loop-then-bank-queue-score.md` - PLAN-0001, W-001 Step 2 and Evidence
- `docs/decisions.md` - numbered log; **decision 72** defines the verifier loop, 69-72 the content rules
- `docs/decisions/0001-build-order-after-review-loop.md` - ADR-0001, phase ordering
- `/tmp/ayc-review/round13.md` - round 13 review (rounds 14-16 live in subagent transcripts)
- `/tmp/r13-sample2/`, `/tmp/r13-verify/`, `/tmp/r13-reverify/` - verifier batches and OUT files
- `docs/handoff/rounds/` - prior-round handoffs and reviews (moved from `~/Projects/ayc-wt/` on 2026-10-08) (the `/tmp/ayc-codex/` handoffs were deleted 2026-10-08)
- `~/Claude + Obsidian/Projects/AYC/AYC Log.md` - vault log, `## 2026-10-07`
- `~/.config/opencode/AGENTS.md` - standing rules (CDP/worktree protocol, subagent selection, honesty about unverified results)
