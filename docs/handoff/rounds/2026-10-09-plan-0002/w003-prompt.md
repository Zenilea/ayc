<task>
Create `scripts/footprint-guard.sh`, the footprint guard for AYC, with its tests and its report-only daily LaunchAgent. This is Work Item W-003 of docs/plans/0002-bounded-disk-footprint.md; read its block and docs/decisions/0002-bounded-disk-footprint.md, 0003-footprint-guard-schedule.md and 0005-disk-budget-metric.md first. Read scripts/footprint.sh (measures shown and real size; `--json` gives bytes), scripts/wt-prune.sh (the lsof working-directory check you must reuse, and the bash 3.2 style), scripts/install.sh and launchd/ai.ayc.docsync.plist.tmpl (how LaunchAgents are templated and installed), and scripts/test/wt-prune.sh plus scripts/test/install-dry-run.sh (test style).

What the guard does, in order:
1. Measures with `bash "$SCRIPT_DIR/footprint.sh" --json` (the five default targets; env overrides AYC_WT_DIR, AYC_DEPLOY_DIR, AYC_DATA_DIR, AYC_PNPM_STORE pass through) and `df`-equivalent free space from that JSON.
2. Finds candidate build output: every directory matching `$AYC_WT_DIR/*/apps/web/.next` (AYC_WT_DIR defaults to $HOME/Projects/ayc-wt) and `$ROOT/apps/web/.next` where ROOT is the checkout containing the script (repo_root from lib.sh). Nothing else is ever a candidate. Each candidate's checkout is its `../..` (the directory that contains `apps/`). A candidate is skipped (kept, with the reason printed) when: its real path or its checkout's real path is inside `${AYC_DEPLOY_DIR:-$HOME/Projects/ayc-deploy}` (resolve both with `pwd -P`; this check comes first and is absolute); the path is a symlink; its basename is not `.next` or its parent's basename is not `web`; a process has its working directory inside the checkout (the lsof -d cwd -Fn check from wt-prune.sh, including the "lsof failed → treat everything as in use" behaviour); or the current directory is inside that checkout. Otherwise it is unused and the guard deletes it with `rm -rf` on the resolved path, after measuring it with `footprint.sh --json --target <path>` so the reclaimed real bytes are known. Report each candidate as `delete <path>: <real GB> GB` or `keep <path>: <reason>`.
3. Lists what wt-prune would remove by running `bash "$SCRIPT_DIR/wt-prune.sh" --dry-run` and printing its lines indented; the guard itself never removes a worktree. It also counts leftovers: worktrees listed by `git -C "$ROOT" worktree list --porcelain` other than ROOT itself (any path under AYC_WT_DIR or elsewhere). Leftover means a worker worktree still exists, whatever its state.
4. Measures again after deletion and prints: reclaimed real bytes (sum of the deleted candidates' real bytes, as measured before deletion) and free-space change (after minus before). In JSON these are numbers.
5. Applies the budget from ADR-0005 to the after-measurement. Thresholds live in one place at the top of the script, as decimal GB, with env overrides only for tests: AYC_BUDGET_REAL_GB (default 8), AYC_BUDGET_FREE_GB (default 40), AYC_BUDGET_SHOWN_GB (default 20). Real total over the real budget blocks; free space under the free budget blocks; shown total over the shown budget only warns. A block prints `BLOCK: <cause with numbers>` and ends with exit 2; a warning prints `WARN: <cause with numbers>` and does not change the exit code.

Flags:
- `--dry-run`: deletes nothing, prints `[dry-run] delete ...` for what it would delete, still measures and applies the budget.
- `--report-only`: deletes nothing and does not say "would delete"; prints candidates as `unused <path>` instead. For the scheduled run.
- `--fail-on-leftovers`: exit 3 (after printing everything) when leftovers exist and the budget did not already block. Round open and the scheduled run use it.
- `--notify`: when the exit code is non-zero, also run `osascript -e 'display notification "<first BLOCK/WARN/leftover line>" with title "AYC footprint guard"'` best-effort (ignore osascript failure). Nothing else is ever sent anywhere.
- `--json`: instead of the text report, print one JSON object: {"before": <footprint json>, "after": <footprint json>, "candidates": [{"path", "action": "delete"|"keep"|"would-delete"|"unused", "reason", "real_bytes"}], "wt_prune": [<lines>], "leftovers": [<worktree paths>], "reclaimed_real_bytes", "free_change_bytes", "budget": {"real_gb", "free_gb", "shown_gb", "blocks": [<messages>], "warnings": [<messages>]}, "exit_code"}. Build the JSON with /usr/bin/python3 fed by the pieces, not by hand-concatenating strings in bash.
- `-h|--help`: usage, including the three thresholds and the exit codes: 0 within budget, 1 usage or internal error, 2 over budget, 3 leftovers with --fail-on-leftovers.

Text report shape: a header line, the footprint table from `footprint.sh` (text mode is fine to call a second time for display, or format from JSON), the candidate lines, the wt-prune lines, `leftovers: N`, `reclaimed: X.XX GB real, free space change: +Y.YY GB`, then BLOCK/WARN lines, then `Result: ok|blocked|leftovers`.

Safety rules the code must make obvious: the only rm in the script is on a candidate that passed every check above; the deploy check uses resolved paths; never `--force` anything; never touch anything under docs/, node_modules, source files, run logs or the pnpm store; bash 3.2 compatible (no associative arrays, no mapfile); `set -euo pipefail`; log/die from lib.sh.

Schedule (ADR-0003): add `launchd/ai.ayc.footprint.plist.tmpl` modelled on the docsync template: label ai.ayc.footprint, ProgramArguments `/bin/bash {{REPO_ROOT}}/scripts/footprint-guard.sh --report-only --fail-on-leftovers --notify`, WorkingDirectory {{REPO_ROOT}}, PATH {{PATH}}, StartCalendarInterval daily at 09:15, stdout and stderr to {{DATA_DIR}}/logs/footprint.log. In scripts/install.sh add `--footprint-only` (mode footprint), install it in `all` after backup, add ai.ayc.footprint to the uninstall label list, and treat it like backup (no kickstart after bootstrap). Update the usage text. Do not install anything: never run launchctl yourself.

Tests:
- `scripts/test/footprint-guard.sh`: SKIP (print `SKIP footprint-guard: needs macOS APFS`, exit 0) unless Darwin and `cp -c` works, like scripts/test/footprint.sh. Otherwise build a fixture repo under mktemp with scripts/{lib,footprint,wt-prune,footprint-guard}.sh copied in, `git init -b main`, one commit, a fake worktree dir (AYC_WT_DIR) with these git worktrees added from the fixture repo: `idle` (apps/web/.next with 3 MiB of /dev/urandom data, plus `src/a.ts`, `node_modules/pkg/index.js`, `docs/handoff/rounds/note.md`), `busy` (apps/web/.next with 1 MiB, and a background `sleep 300` started with its cwd inside that worktree, killed in the trap), a fake deploy dir (AYC_DEPLOY_DIR, not a worktree) with apps/web/.next containing 1 MiB, a fake data dir (AYC_DATA_DIR) with logs/web.log, a fake pnpm store dir (AYC_PNPM_STORE) with one file, and the fixture repo's own apps/web/.next with 1 MiB. Run the guard from a directory outside all of them (cd "$T"). Assert, each with its own pass line: (a) `--dry-run` exit 0, prints `[dry-run] delete` for idle, nothing deleted (inventory identical); (b) `--report-only` exit 3 with `--fail-on-leftovers` (two leftovers), nothing deleted; (c) the real run exits 3 with --fail-on-leftovers, or 0 without it; idle's .next and the fixture repo's own .next are gone; busy's .next, the deploy .next, src/a.ts, node_modules, docs/handoff/rounds/note.md, logs/web.log and the store file still exist; the reported reclaimed real bytes is within 5% of 4 MiB; `--json` output parses and lists the two deletes and the keeps with reasons; (d) `AYC_BUDGET_REAL_GB=0.000001` makes it exit 2 and print `BLOCK:` naming real usage; `AYC_BUDGET_FREE_GB=100000` exits 2 naming free space; `AYC_BUDGET_SHOWN_GB=0.000001` exits 0 and prints `WARN:`; (e) the wt-prune section appears and names both worktrees as kept or removable without the guard removing either; (f) the deploy path never appears as a candidate action other than keep.
- Add `bash "$ROOT/scripts/test/footprint-guard.sh"` to scripts/test/run.sh right after the footprint.sh line.
- In scripts/test/run.sh, next to the existing plist render checks, render launchd/ai.ayc.footprint.plist.tmpl with render_plist and assert it contains `scripts/footprint-guard.sh --report-only --fail-on-leftovers --notify`, `logs/footprint.log`, the label, and no `{{`.
- In scripts/test/install-dry-run.sh, extend the first dry-run assertions: the output must mention `ai.ayc.footprint.plist` and must not report a kickstart for ai.ayc.footprint (same pattern as the backup assertion on line 24).

Docs: in docs/operations.md, in the Install section where `--web-only`, `--tutor-only`, `--docsync-only`, or `--backup-only` are listed, add `--footprint-only`, and in the "Logs and nightly doc sync" section add one sentence: the `ai.ayc.footprint` LaunchAgent runs `scripts/footprint-guard.sh --report-only --fail-on-leftovers --notify` daily at 09:15, deletes nothing, logs to `~/.local/share/ayc/logs/footprint.log` and posts a notification when AYC is over budget or a worker worktree is left over. Do not rewrite the Worker worktrees section (W-005 does that). Keep lines wrapped like the surrounding text; CI runs Prettier on docs/operations.md.
</task>

<scope>
scripts/footprint-guard.sh (new), scripts/test/footprint-guard.sh (new), launchd/ai.ayc.footprint.plist.tmpl (new), scripts/install.sh, scripts/test/run.sh, scripts/test/install-dry-run.sh, docs/operations.md (the two small edits). Nothing else. No pnpm, no node, no launchctl, no network, no commits.
</scope>

<acceptance_criteria>
1. `bash -n` passes on every shell script touched.
2. `bash scripts/test/footprint-guard.sh`, `bash scripts/test/install-dry-run.sh` and `bash scripts/test/footprint.sh` pass here.
3. `bash scripts/footprint-guard.sh --dry-run` on this machine exits 0, reports the five targets, finds no candidates to delete (there are no worker worktrees and the main checkout's .next, if present, is kept or absent), reports `leftovers: 0`, and prints `Result: ok`. `bash scripts/footprint-guard.sh --report-only --json | /usr/bin/python3 -m json.tool` parses. Note: because you run inside a sandbox whose working directory is this checkout, the main checkout's apps/web/.next must be reported as kept (current directory or in use), never deleted.
4. `bash scripts/install.sh --dry-run --footprint-only` (with HOME pointed at a temp dir and a launchctl shim, as the dry-run test does) reports writing ai.ayc.footprint.plist and no kickstart.
5. Nothing under ~/Projects/ayc-deploy is read for anything but measurement, and no file outside your mktemp directories is deleted by any test or by your runs.
</acceptance_criteria>

<verification_loop>
From the repository root:
- bash -n scripts/footprint-guard.sh scripts/test/footprint-guard.sh scripts/install.sh scripts/test/run.sh scripts/test/install-dry-run.sh
- bash scripts/test/footprint-guard.sh
- bash scripts/test/install-dry-run.sh
- bash scripts/footprint-guard.sh --dry-run
- bash scripts/footprint-guard.sh --report-only --json | /usr/bin/python3 -m json.tool > /dev/null
- bash scripts/footprint-guard.sh --help
Fix anything that fails and rerun. Do not run scripts/test/run.sh in full (it starts servers the sandbox cannot bind); I run it.
</verification_loop>

<action_safety>
This script deletes directories, so be conservative: every deletion path must pass the deploy check, the basename/parent check, the symlink check and the lsof check, in that order, and the dry-run and report-only modes must share the same decision code with only the final rm gated. Preserve unrelated uncommitted files in the checkout (docs/handoff/rounds/2026-10-09-plan-0002/ has prompt files; .claude/ is untracked; leave both). No pnpm, no node, no launchctl, no network, no new dependencies, no commits.
</action_safety>

<output_contract>
Report in under 350 words: outcome; changed files, one line each; each verification command with its exact result line (include the full `--dry-run` text report from this machine); remaining risks, especially any path where a deletion decision could be wrong; blockers.
</output_contract>
