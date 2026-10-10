Eleventh review at f2d622bb scored 9 everywhere. Four LOW polish items remain; fix them in scripts/wt-prune.sh, scripts/test/wt-prune.sh and docs/operations.md only. Report under 150 words with each verification result line.

1. Add allowlist tests that pin the apps/packages condition: `src/web/dist/x` and `imports/a/dist/x` must keep the worktree (named), so a mutant allowing a build name at index 2 for any first segment fails.
2. When ref enumeration (for-each-ref) fails, keep with reason `could not list branches` instead of `protected branch <name>`; add a git-shim test that fails only `for-each-ref refs/heads` and asserts that reason.
3. docs/operations.md around lines 83-84: say "Paths outside apps/ and packages/ use only the first-segment or basename rule, so imports/dist/report.csv is not build output" and "any untracked path that is not ignored keeps the worktree". Mirror in docs/handoff/rounds/README.md if the same sentences exist there.
4. Rename OTHER_IGNORED_COUNT to BUILD_IGNORED_COUNT and the reused FIND_STATUS for inspect_ignored_paths to SCAN_STATUS.

Verify: /bin/bash -n scripts/wt-prune.sh scripts/test/wt-prune.sh; /bin/bash scripts/test/wt-prune.sh; /bin/bash scripts/test/round.sh (foreground); confirm the item-1 mutant fails, restore it (git diff must show only intended changes).
