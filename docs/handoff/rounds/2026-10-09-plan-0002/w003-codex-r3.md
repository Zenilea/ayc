Implemented the review fixes. All requested checks passed; no blockers.

Changed files:

- [scripts/footprint-guard.sh](/Users/<owner>/Projects/ayc/scripts/footprint-guard.sh)
- [scripts/footprint.sh](/Users/<owner>/Projects/ayc/scripts/footprint.sh)
- [scripts/wt-prune.sh](/Users/<owner>/Projects/ayc/scripts/wt-prune.sh)
- [scripts/test/footprint-guard.sh](/Users/<owner>/Projects/ayc/scripts/test/footprint-guard.sh)
- [scripts/install.sh](/Users/<owner>/Projects/ayc/scripts/install.sh)
- [scripts/test/run.sh](/Users/<owner>/Projects/ayc/scripts/test/run.sh)
- [scripts/test/install-dry-run.sh](/Users/<owner>/Projects/ayc/scripts/test/install-dry-run.sh)
- [launchd/ai.ayc.footprint.plist.tmpl](/Users/<owner>/Projects/ayc/launchd/ai.ayc.footprint.plist.tmpl)
- [docs/operations.md](/Users/<owner>/Projects/ayc/docs/operations.md)

Verification results:

- `bash -n` on all touched shell scripts — `PASS bash -n`
- `bash scripts/test/footprint-guard.sh` — exit 0; all fixture assertions passed.
- `bash scripts/test/wt-prune.sh` — exit 0; `PASS main worktree and main branch remain untouched`
- `bash scripts/test/footprint.sh` — exit 0; all five checks passed.
- `bash scripts/test/install-dry-run.sh` — exit 0; all five checks passed.
- JSON parse — `PASS --json parse`
- `git diff --check` — `PASS git diff --check`

`bash scripts/footprint-guard.sh --dry-run` (exit 0):

```text
AYC footprint guard
AYC disk footprint — 2026-10-10 00:34:42 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/<owner>/Projects/ayc                            0.69       0.03      27471
worker worktrees         /Users/<owner>/Projects/ayc-wt                         0.00       0.00          0
production checkout      /Users/<owner>/Projects/ayc-deploy                     0.85       0.23      23577
run logs                 /Users/<owner>/.local/share/ayc/logs                   0.00       0.00          4
pnpm store               /Users/<owner>/Library/pnpm/store                      1.47       0.01      55226
total                                                                           3.00       0.28
Disk: /Users/<owner>/Projects/ayc — 245.11 GB volume, 92.57 GB free
wt-prune:
  Summary: would remove 0, kept 0, stale 0
leftovers: 0
reclaimed: 0.00 GB real, free space change: +0.00 GB
Result: ok
```

Residual risk: a concurrent filesystem change in the brief interval after final revalidation and `rm -rf` could still change the target. The guard re-resolves and rechecks immediately before deletion.