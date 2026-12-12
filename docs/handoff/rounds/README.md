# Round handoffs and reviews

Notes from the review-loop rounds that a later session may need. They were kept in
`~/Projects/ayc-wt/` until 2026-10-08, when the worker worktrees there were removed,
and were moved here so worktree cleanup cannot delete them.

| Path | What it is |
|---|---|
| `2026-10-06-review-thermo-r2.md` | Full review of the mock-exam wave, verdict BLOCK (lost Section II drafts, stuck grading). |
| `2026-10-06-review-round3.md` | Next full review: confirms the thermo-r2 blockers fixed, verdict BLOCK on new findings. |
| `2026-10-06-round7-codex-handoff/` | Round 7 working set: Codex task prompts, shared conventions, worker outputs and session IDs (`codex/`), review briefs and verdicts for rounds 1 to 7 (`review/`), and the gate runner `ayc-gates.sh`. |
| `2026-10-07-session-handoff-rounds-10-13.md` | Running session handoff, started after round 10 merged and updated with status through the 2026-10-07 13:20 stop for handoff to OpenCode. Was `~/Projects/ayc-wt/HANDOFF.md`. |
| `2026-12-11-vertex-usage-archive/README.md` | Archive of the November 2026 Vertex AI $300 credit window, recorded spend (~$27), 403 block, and stored benchmark/verification outputs (PLAN-0003 W-002). |

The notes are kept as written. Paths inside them under `/tmp/ayc-codex/`,
`/tmp/ayc-review/` and `~/Projects/ayc-wt/r*-*` no longer exist.

Put new round handoffs, reviews and worker prompts here, named
`YYYY-MM-DD-<what>.md`.

## Orchestrator checklist

- Open: run `bash scripts/round.sh open 2026-10-10-r18`; confirm its guard
  passes and review current usage before starting workers.
- Per worker: run
  `bash scripts/round.sh worker 2026-10-10-r18 <name> --content -- <command> [args...]`
  or use `--code`. Tell workers not to build or run e2e. Content workers run
  `sh -c "$AYC_CONTENT_CHECK"`. Run Codex with `-s workspace-write` inside the
  worker worktree.
- Integration: the integration worktree is the main checkout itself. Merge
  worker branches there with `git merge --no-ff <round>/<name>`, run the
  needed checks there, then wait for CI. Push only with the owner's approval.
- After: run `bash scripts/round.sh close <round>`; confirm the guard report is
  within 0.2 GB of the baseline in `.runs/<round>/round.json`, compared with
  `close.json`. Close prunes only this round's clean worktrees under
  `AYC_WT_DIR` whose recorded HEAD is an ancestor of the selected base. Rebases,
  cherry-picks (even identical patches), and branches with unintegrated merge
  commits are kept; remove them by hand with `git worktree remove <path>` then
  `git branch -D <branch>`. Close deletes ignored build output only when the
  first path segment or basename is exactly `node_modules`, `.next`, `.turbo`,
  `dist`, `coverage`, `playwright-report`, or `test-results`, or the basename
  ends in `.tsbuildinfo` or is exactly `.DS_Store`. It also counts when the
  first path segment is `apps` or `packages` and the third path segment is
  exactly one of those build names. Thus `apps/web/node_modules/.bin/next`,
  `packages/db/dist/index.js`, and `apps/web/.next/cache/x` are build output;
  `apps/web/src/dist.txt` and `packages/db/imports/dist/x` are not. Paths
  outside `apps/` and `packages/` use
  only the first-segment or basename rule, so `imports/dist/report.csv` is not
  build output. Any untracked path that is not ignored keeps the worktree.
  Every other ignored path keeps the worktree and names the first one. Worktrees with
  skip-worktree or assume-unchanged files, sparse checkout, or submodules are
  always kept. If a round worktree directory is gone, close removes only its
  Git worktree registration and leaves its branch; it never changes other
  worktrees' registrations. `wt-prune.sh` refuses to run inside the deploy
  checkout. Any case-insensitive `.git` entry at least two levels below a
  worktree root keeps it as `nested repository: <path>`, including under
  `node_modules`. Worktrees on `main`, `master`, the selected base branch, or a
  branch checked out in another worktree are kept as `protected branch <name>`;
  unborn or dangling HEADs are kept as `no commit at HEAD`. Grafts or replace
  refs make the tools refuse to run. Protected branch comparisons ignore case;
  a base name resolving to multiple local, tag, or remote-tracking refs is
  refused as `ambiguous base`. Symlinked worktree paths are kept as
  `symlinked path`, and failed or noisy filesystem scans keep the worktree as
  `unreadable directory`. There is a small window between the final recheck and
  `git worktree remove` in which another process could change a worktree. Keep
  nothing needed later in `/tmp` or `~/Projects/ayc-wt`.
