Updated `wt-prune.sh` and its test. All requested checks passed.

- `/bin/bash -n scripts/wt-prune.sh scripts/test/wt-prune.sh` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — `PASS branch checked out in the main worktree is retained when another checkout is pruned`; the untracked-status mutant was caught.
- `/bin/bash scripts/test/round.sh` — `PASS worker rejects unknown rounds and invalid round or worker names before creating a worktree`.

Git here lacks `worktree add --relative-paths`; the test reported `NOTE git worktree add --relative-paths unavailable` and passed the hand-written relative `gitdir` fixture instead.