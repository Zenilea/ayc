Implemented the review items. No blockers.

- [wt-prune.sh](/Users/<owner>/Projects/ayc/scripts/wt-prune.sh): renamed the counters, and reports branch-list failures as `could not list branches`.
- [test/wt-prune.sh](/Users/<owner>/Projects/ayc/scripts/test/wt-prune.sh): added both out-of-scope allowlist cases, a mutant check, and a `for-each-ref` failure shim.
- [operations.md](/Users/<owner>/Projects/ayc/docs/operations.md) and [rounds README](/Users/<owner>/Projects/ayc/docs/handoff/rounds/README.md): clarified build-output and untracked-path rules.

Verification:

- `/bin/bash -n scripts/wt-prune.sh scripts/test/wt-prune.sh` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh` — exit 0; `PASS workspace package build outputs are allowlisted only at the third segment`; `PASS branch enumeration failures keep the worktree with a distinct reason`.
- `/bin/bash scripts/test/round.sh` — exit 0.
- Allowlist mutant — caught: both invalid paths were misclassified by the mutant, as asserted by the test.
- `git diff --check` — exit 0.