A harsh review of the whole tooling found three blockers, each reproduced in a fixture. Fix everything below. Scope now includes scripts/lib.sh, scripts/wt-prune.sh, scripts/footprint-guard.sh and their tests, besides round.sh, its test and the docs. Report under 350 words with each verification command's result line.

Shared helpers first (scripts/lib.sh), so the three scripts stop diverging:
- `canonical_dir <path>`: prints the on-disk canonical path using `(cd -P "$path" && /bin/pwd -P)` (the external /bin/pwd returns on-disk case on APFS; bash's builtin does not); fails if the directory does not exist.
- `file_identity <path>`: prints `dev:inode` via `stat -f '%d:%i'`.
- `path_is_inside_identity <path> <dev:inode>`: the ancestor walk the guard already has, moved here.
- `cwd_in_use <canonical_dir>`: runs `lsof -d cwd -Fn` once per call (or takes a pre-captured list as a second argument), canonicalizes each cwd with `canonical_dir` where it exists, and returns 0 when any equals the directory or lies under it; returns 0 (in use) when lsof is missing or fails. No `tr` per line.
Use these helpers in wt-prune.sh, footprint-guard.sh and round.sh in place of their private copies.

1. BLOCKER, round.sh deploy protection: always protect `$HOME/Projects/ayc-deploy` when it exists and `AYC_DEPLOY_DIR` when set (die if set and missing), by identity like the guard; refuse when `AYC_WT_DIR`, `ROOT`, or any worktree path to be created or cleaned is inside a protected deploy root, regardless of letter case. Test: exact, case-variant and override cases, each asserting that nothing under the fake deploy dir is created or deleted and that round.sh exits 1 before acting.

2. BLOCKER, in-use check case: with the shared `cwd_in_use`, a worktree whose path was typed in different case than lsof reports must still count as in use. Test in wt-prune and round close: a background sleep with cwd inside the worktree, the worktree referenced through a case-variant AYC_WT_DIR; its .next and the worktree survive.

3. BLOCKER, close scope: add to wt-prune.sh `--under <dir>` (only worktrees whose canonical path is under that directory) and `--branch-prefix <prefix>` (only worktrees whose branch starts with the prefix); round.sh close passes `--under "$WT_DIR" --branch-prefix "$ROUND/"`. Also make wt-prune keep, with reason `ignored secrets`, any worktree whose `git status --porcelain --ignored` lists an ignored path whose basename starts with `.env` and is not `.env.example`; print the count of other ignored paths it will remove in the remove line. Tests: a merged clean worktree outside --under is untouched; a merged clean worktree with a `.env.local` is kept and named; the docs say what close prunes.

4. Check-then-delete race: in both round.sh (cleanup and close) and footprint-guard.sh, perform the deletion as `(cd -P "$web_dir" && [ "$(/bin/pwd -P)" = "$expected_web" ] && [ ! -L .next ] && rm -rf ./.next)` so a parent swapped for a symlink between the check and the rm cannot redirect it; keep a symlinked `.next` in round.sh exactly as the guard does.

5. round.sh close uses the guard's exit status: exit 4 if round worktrees remain, else 2 if the guard blocked (print its BLOCK lines), else 0. Document it. A guard failure must produce a clear die message, not a Python traceback.

6. At worker launch write `$RUN_DIR/$NAME.pgid` with the worker's process group id; `status` and `close` report any still-live group (`pgrep -g`) as `worker <name> still running (pgid N)`; close refuses to prune a worktree whose worker group is still alive. Refuse a reused worker name whose status or pgid file exists. After a normal finish, wait briefly for the group after the best-effort TERM before deleting .next.

7. Docs: the README checklist starts with `bash scripts/round.sh open <round>` and shows the round and worker arguments; the Codex example in docs/operations.md becomes `bash scripts/round.sh worker <round> <name> --content -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh docs/handoff/rounds/<round>/<name>-prompt.md` and says to run parallel workers in the background; move the footprint paragraph in "Logs and nightly doc sync" below the doc-sync code block so the "Preview doc sync" sentence stays with its block.

8. Tests: scripts/test/footprint-guard.sh line ~269 must require exit 3 exactly; the deploy-copy assertions around 351-357 must run the guard in a mode where the deploy .next is actually scanned (make it a candidate under a worktree-shaped path inside the fake deploy dir reachable through AYC_WT_DIR) so they can fail; add a HUP test for round.sh; remove the unreachable line ~151 in round.sh.

9. Guard performance: build the text table from after.json instead of a third footprint.sh walk.

Verify: /bin/bash -n on every touched script; /bin/bash scripts/test/wt-prune.sh; /bin/bash scripts/test/footprint-guard.sh; /bin/bash scripts/test/round.sh; /bin/bash scripts/test/footprint.sh; bash scripts/footprint-guard.sh --dry-run; grep -n 'rm -rf' scripts/round.sh scripts/footprint-guard.sh scripts/wt-prune.sh.
