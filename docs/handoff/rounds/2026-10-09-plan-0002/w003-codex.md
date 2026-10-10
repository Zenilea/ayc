Implemented the footprint guard, its APFS fixture test, and the report-only daily LaunchAgent. The live dry-run found no candidates, zero leftovers, and returned `Result: ok`. Nothing was installed.

### Changed files

- [scripts/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/footprint-guard.sh)
- [scripts/test/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/test/footprint-guard.sh)
- [launchd/ai.ayc.footprint.plist.tmpl](/Users/adhitya/Projects/ayc/launchd/ai.ayc.footprint.plist.tmpl)
- [scripts/install.sh](/Users/adhitya/Projects/ayc/scripts/install.sh)
- [scripts/test/run.sh](/Users/adhitya/Projects/ayc/scripts/test/run.sh)
- [scripts/test/install-dry-run.sh](/Users/adhitya/Projects/ayc/scripts/test/install-dry-run.sh)
- [docs/operations.md](/Users/adhitya/Projects/ayc/docs/operations.md)

### Verification

- `bash -n scripts/footprint-guard.sh scripts/test/footprint-guard.sh scripts/install.sh scripts/test/run.sh scripts/test/install-dry-run.sh` — exit 0.
- `bash scripts/test/footprint-guard.sh` — PASS for dry-run, lsof failure handling, report-only leftovers, safe deletion, budgets, wt-prune, and deploy exclusion.
- `bash scripts/test/install-dry-run.sh` — PASS, including footprint-only install without kickstart.
- `bash scripts/test/footprint.sh` — all five checks PASS.
- `bash scripts/footprint-guard.sh --report-only --json | /usr/bin/python3 -m json.tool > /dev/null` — exit 0.
- `bash scripts/footprint-guard.sh --help` — printed the 8/40/20 GB defaults and exit codes 0–3.
- Plist render and `plutil -lint` — `footprint.plist: OK`.
- `git diff --check` — exit 0.

`bash scripts/footprint-guard.sh --dry-run` — exit 0; full report:

```text
AYC footprint guard
AYC disk footprint — 2026-10-10 00:05:18 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/adhitya/Projects/ayc                            0.69       0.03      27462
worker worktrees         /Users/adhitya/Projects/ayc-wt                         0.00       0.00          0
production checkout      /Users/adhitya/Projects/ayc-deploy                     0.85       0.23      23577
run logs                 /Users/adhitya/.local/share/ayc/logs                   0.00       0.00          4
pnpm store               /Users/adhitya/Library/pnpm/store                      1.47       0.01      55226
total                                                                           3.00       0.27
Disk: /Users/adhitya/Projects/ayc — 245.11 GB volume, 92.57 GB free
wt-prune:
  Summary: would remove 0, kept 0, stale 0
leftovers: 0
reclaimed: 0.00 GB real, free space change: +0.00 GB
Result: ok
```

**Remaining risk:** the lsof check is a snapshot; another process could enter a checkout after the check and before `rm`. Deletion remains limited to resolved `.next` candidates that passed the deploy, symlink, path, process, and current-directory checks. `scripts/test/run.sh` was not run, as requested.