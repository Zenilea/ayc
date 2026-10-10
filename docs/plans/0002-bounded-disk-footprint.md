---
format_version: 1
id: PLAN-0002
status: completed
created: 2026-10-09
updated: 2026-10-10
---

# Keep AYC's disk footprint bounded by tooling, not by remembered rules

## Goal

AYC's disk use on the Mac Mini stays near its baseline (about 3 GB real) across rounds, enforced by tooling (ADR-0002): self-cleaning rounds, build-free workers and a footprint guard with a disk budget.

Plan-wide constraints:

- Fable orchestrates. Workers are Opus 5.5, Sonnet 5.5, Haiku 5.5 and Codex models. Codex implements; Claude reviews the actual files, reruns checks and signs off.
- Codex runs with -s workspace-write, never full access, and never runs pnpm exec or pnpm scripts.
- Measure real (unshared) disk and report Finder's shown size beside it.
- Automation deletes only regenerable output (.next) and clean worktrees whose commits are all in main. Anything else needs owner confirmation.
- ~/Projects/ayc-deploy is production: measured, never modified.
- Anything a later session needs is kept in the repo (docs/handoff/rounds/), never in /tmp.
- launchd changes, pushes and deploys need owner approval.

## Non-goals

- Mac-wide cleanup outside AYC (the separate mac-maintenance plan).
- Changing Next.js output paths (distDir) or production's build layout.
- Moving workers off the Mini, onto a separate volume, or into a fixed pool of reusable worktrees.
- Shrinking the pnpm store or the Playwright browser cache.

## Work items

### W-001 One command reports AYC's real and shown disk use

Status: done
Depends on: []
Blocked by: []
Decisions: [ADR-0002]
Outcome: scripts/footprint.sh reports shown size, real (unshared) size and disk free space for the main checkout, ~/Projects/ayc-wt, ~/Projects/ayc-deploy, the AYC run-log directory and the pnpm store.
Acceptance: A test in scripts/test/run.sh shows an APFS clone (cp -c) counted in shown size but not real size, and a unique file counted in both. On the Mini, adding and removing a 1 GB unique file changes the reported real total within 10% of the df change. It installs nothing (bash plus macOS /usr/bin/python3 3.9 or the repo's Node 22).
Instructions: []
Steps:
1. [status: done] Implement scripts/footprint.sh with real size from the APFS private-size attribute (getattrlist ATTR_CMNEXT_PRIVATESIZE), plus its test, and add the test to scripts/test/run.sh.
2. [status: done] Run it on the Mini with the 1 GB df check and record the output.
Evidence: scripts/test/run.sh 41 PASS; 1 GB add/remove matched df within 1.2%, report in docs/handoff/rounds/2026-10-09-plan-0002/w001-evidence.md

### W-002 The main checkout's node_modules shares the pnpm store again

Status: done
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0002]
Outcome: The main checkout's node_modules is made of clones of the pnpm store, as the production checkout's already is.
Acceptance: scripts/footprint.sh reports under 0.05 GB real for ~/Projects/ayc/node_modules. pnpm-lock.yaml is unchanged. pnpm typecheck and bash scripts/test/run.sh pass in the main checkout.
Instructions: []
Steps:
1. [status: done] With no dev server or build running from the main checkout, delete node_modules and run pnpm install --frozen-lockfile outside any Codex sandbox, then measure.
Evidence: node_modules 0.57 GB real before, 0.00 after; lockfile md5 unchanged; typecheck exit 0; run.sh 41 PASS. docs/handoff/rounds/2026-10-09-plan-0002/w002-evidence.md

### W-003 A footprint guard reclaims unused build output and enforces the disk budget

Status: done
Depends on: [W-001]
Blocked by: []
Decisions: [ADR-0002, ADR-0003, ADR-0005]
Outcome: scripts/footprint-guard.sh deletes only .next directories that no process is using, lists worktrees wt-prune would remove, and exits non-zero naming the cause when AYC breaks the budget in ADR-0005. It runs on the schedule in ADR-0003.
Acceptance: Tests show an idle worktree's .next deleted; a .next under a running process's working directory kept; ayc-deploy, source, node_modules, docs/handoff/rounds and run logs never deleted; --dry-run deleting nothing; each budget threshold blocking or warning as ADR-0005 states. On the Mini the reclaimed space it reports matches the df change within 10%.
Instructions: []
Steps:
1. [status: done] Implement the guard and its tests, reusing wt-prune.sh's lsof working-directory check, and add the tests to scripts/test/run.sh.
2. [status: done] Add the schedule ADR-0003 accepts; any LaunchAgent goes through launchd/ and scripts/install.sh and is installed only with owner approval.
3. [status: done] Run the guard on the Mini and record its report and the df comparison.
Evidence: 18 guard tests, run.sh 62 PASS; Mini reclaimed 0.52 GB vs df 521 MB; Opus review r2 no blockers, r3-r4 fixes applied; LaunchAgent template added, not installed. See w003-evidence.md

### W-004 content:check validates a given worktree with the main checkout's tools

Status: done
Depends on: []
Blocked by: []
Decisions: [ADR-0002, ADR-0004]
Outcome: content:check accepts a content root, so a worktree without node_modules is checked by the main checkout's installed tools without pnpm.
Acceptance: Without the option, behaviour and CI are unchanged. Tests show a fixture tree with a known defect failing under the option while main passes. From inside codex exec -s workspace-write, in a worktree with no node_modules, the main checkout's tsx run by absolute path with the option reports that worktree's content, not main's.
Instructions: []
Steps:
1. [status: done] Add the root option to packages/content/bin/content-check.ts (its root is fixed at line 31) with tests.
2. [status: done] Run the sandbox check above and record the result.
Evidence: vitest 4 passed, run.sh 65 PASS, default output unchanged; sandbox run validated the worktree's defect only via node --import loader (tsx CLI needs a socket). w004-evidence.md

### W-005 Round tooling creates, tracks and tears down every worker worktree

Status: done
Depends on: [W-003, W-004]
Blocked by: []
Decisions: [ADR-0002, ADR-0004]
Outcome: scripts/round.sh is how rounds create worker worktrees. open checks the guard and leftovers; worker creates a content or code worktree, runs the given worker command, and on exit deletes .next and saves outputs to docs/handoff/rounds/ and logs to a git-ignored run directory in the main checkout; close prunes merged worktrees and generated output and reports anything kept.
Acceptance: Tests on a throwaway repo show open refusing on leftovers or an over-budget guard; content worktrees made as ADR-0004 states; normal and failing worker exits cleaning up and saving outputs; close leaving no worktree for a round integrated by merge; a rebased or unmerged branch kept, named and causing a non-zero exit; a SIGKILLed worker's leftovers caught by close. It never uses --force and never touches ayc-deploy. docs/operations.md describes the commands, worker roles, that only the integration worktree and CI build or run e2e, and that rounds integrate by merge.
Instructions: []
Steps:
1. [status: done] Implement scripts/round.sh and its tests and add them to scripts/test/run.sh.
2. [status: done] Rewrite the Worker worktrees section of docs/operations.md and add an orchestrator checklist to docs/handoff/rounds/README.md.
Evidence: round test 21 PASS, run.sh 86 PASS; two Opus reviews, blockers fixed, safety 8 at r2; docs rewritten. docs/handoff/rounds/2026-10-09-plan-0002/w005-evidence.md

### W-006 A trial round proves the footprint stays bounded

Status: done
Depends on: [W-002, W-005]
Blocked by: []
Decisions: [ADR-0002]
Outcome: A round of small real tasks runs through the tooling and leaves AYC at its baseline footprint.
Acceptance: At least two content workers and one code worker run through scripts/round.sh, one killed with SIGKILL. No worker worktree contains apps/web/.next during the round. After close no worktree remains for the round, and the guard reports real usage within 0.2 GB of the pre-round baseline and within budget. Nothing needed later is in /tmp. CI is green on main. A harsh Opus review of round.sh and the guard scores every dimension 9 or more and finds no path that deletes non-generated content or touches ayc-deploy.
Instructions: []
Steps:
1. [status: done] Run the trial round and record the guard's before, during and after reports.
2. [status: done] Run the harsh Opus review; send findings to Codex and re-review until every dimension is 9 or more.
3. [status: done] Add a CHANGELOG entry and record the result in the vault AYC Log.
Evidence: [2026-10-10 trial2: 2 content + 1 code worker; round.sh killed at 20 s; close 4 then 0; no .next in worktrees; guard ok (docs/handoff/rounds/2026-10-10-trial2/trial2-log.md), 2026-10-10 harsh Opus review rounds 1-11 (w006-review-r1..r11.md); r11 at f2d622bb scored 9 in every dimension and found no path to ayc-deploy or non-generated data, 2026-10-10 local gates at 359586e2: script suites 146 PASS; lint 0; typecheck 0; vitest 449/182/65/49; prettier; content:check; visual patterns 0; CHANGELOG and vault AYC Log written, CI on main: run 38086835413 at 10c9a6f5 failed in test:scripts (wt-prune test assumed case-insensitive FS on ubuntu); fixed at 8bc570b3 (Darwin-only skip, loud fixture failures), run 38087839803 green 2026-10-10]
