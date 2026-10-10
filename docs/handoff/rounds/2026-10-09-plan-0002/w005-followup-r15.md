<task>
CI run 38086835413 on ubuntu-latest failed in `pnpm test:scripts`. The log ends right after `Preparing worktree (new branch 'log-evidence-branch')` with no FAIL line. Cause: `scripts/test/wt-prune.sh` assumes a case-insensitive filesystem. On Linux ext4, `CASE_WORKTREES` (the lower-cased copy of `$WORKTREES`) is a different directory, so `IN_USE_PHYSICAL="$(cd "$IN_USE" ... && /bin/pwd -P)"` fails and `set -e` exits silently. The suite also relies on BSD `stat -f` through lib.sh `file_identity`. footprint.sh, footprint-guard.sh and round.sh tests already skip on non-Darwin; wt-prune.sh does not.
</task>
<scope>
Edit only `scripts/test/wt-prune.sh`. Do not touch scripts/lib.sh, scripts/wt-prune.sh, the CI workflow, or any other test.
</scope>
<acceptance_criteria>
1. At the top of scripts/test/wt-prune.sh (right after `set -euo pipefail`), add the same style of guard the sibling suites use: if `uname -s` is not Darwin, print `SKIP wt-prune: needs macOS APFS (case-insensitive paths, BSD stat)` and exit 0.
2. Every command substitution whose failure would otherwise exit silently under set -e in the fixture setup (at least the IN_USE_PHYSICAL assignment) gets an explicit `|| fail '<reason>'` so a future environmental failure prints a FAIL line instead of nothing.
3. On macOS the suite still prints exactly the same PASS lines as before (48 PASS) and exit 0.
4. `bash -n scripts/test/wt-prune.sh` passes; the file runs under /bin/bash 3.2.
</acceptance_criteria>
<verification_loop>
Run `/bin/bash scripts/test/wt-prune.sh | grep -c '^PASS'` (expect 48) and `/bin/bash scripts/test/run.sh | tail -3`. Do not run pnpm or pnpm exec.
</verification_loop>
<action_safety>
Preserve all existing assertions and mutants. Do not widen scope, add dependencies or change any script under scripts/ other than the test file named above.
</action_safety>
<output_contract>
Summarize: changed lines, the exact verification commands and their result lines, residual risks.
</output_contract>
