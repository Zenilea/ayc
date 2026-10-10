Second review passed on safety but asks for these before the trial round. Same scope; fix all, rerun, report under 250 words.

1. Add `< /dev/null` to both background launches (pnpm install and the worker command) so a worker in its own process group never reads the terminal and stops on SIGTTIN.
2. `trap 'on_signal 129' HUP` alongside INT and TERM, and mask HUP during finalize as well.
3. In on_signal, after `kill -TERM -- -"$WORKER_PID"`, wait up to 10 seconds (poll `kill -0` in a loop with sleep 1) and then `kill -KILL -- -"$WORKER_PID"` before the final wait, so a worker that ignores TERM cannot hang round.sh.
4. On normal worker exit, before finalize, also `kill -TERM -- -"$WORKER_PID"` best-effort (ignore errors) so descendants the command left in its process group do not keep running while .next is deleted; record the PID before clearing it.
5. Replace `trap - INT TERM` before the final finalize with `trap '' INT TERM HUP`, so no window exists.
6. Treat a malformed or unreadable close.json as "closed" (refuse the worker with a message to run open), not as "not newer".
7. Capture `git -C "$ROOT" worktree list --porcelain` into a temp file first and die if it fails, instead of reading it through process substitution.
8. Report a path mismatch as `kept <path>: unexpected path` and keep `symlinked path` for the symlink cases.
9. Tests: give the other round's worktree an `apps/web/.next/keep` file in the collision case and assert it survives close; add a case where `$WORKTREE` itself is replaced by a symlink to a directory holding apps/web/.next (the target's .next must survive both worker finalize and close); assert in the INT and TERM cases that the worktree's apps/web/.next is gone afterwards and that no process from the worker's group survives (use `pgrep -g` or record the group PID); actually run `sh -c "$AYC_CONTENT_CHECK"` from a content worker in the fixture with a stub `node` on PATH that prints its arguments, and assert the printed arguments contain `--import`, `tsx/dist/esm/index.mjs` and `--root <worktree>/packages/content`.
10. Suppress the job-control "Terminated" noise: run the background launches inside a subshell with `set -m` scoped there, or redirect the job-control message by wrapping the wait in `{ wait "$pid"; } 2>/dev/null` if that is enough on bash 3.2; verify on this machine that a TERM to a worker no longer prints `Terminated: 15` on round.sh's stderr.

Verify: bash -n; /bin/bash scripts/test/round.sh; /bin/bash scripts/test/footprint-guard.sh; /bin/bash scripts/test/wt-prune.sh; and a manual check from a pty is not possible here, so instead run a worker whose command is `sh -c 'read x'` with stdin from the terminal unavailable and confirm it exits promptly rather than hanging.
