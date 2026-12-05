Implemented the blockers and requested test coverage. No LaunchAgent was installed.

**Changed files**

- [scripts/footprint-guard.sh](/Users/<owner>/Projects/ayc/scripts/footprint-guard.sh)
- [scripts/footprint.sh](/Users/<owner>/Projects/ayc/scripts/footprint.sh)
- [scripts/test/footprint-guard.sh](/Users/<owner>/Projects/ayc/scripts/test/footprint-guard.sh)
- [launchd/ai.ayc.footprint.plist.tmpl](/Users/<owner>/Projects/ayc/launchd/ai.ayc.footprint.plist.tmpl)
- [scripts/install.sh](/Users/<owner>/Projects/ayc/scripts/install.sh)
- [scripts/test/run.sh](/Users/<owner>/Projects/ayc/scripts/test/run.sh)
- [scripts/test/install-dry-run.sh](/Users/<owner>/Projects/ayc/scripts/test/install-dry-run.sh)
- [docs/operations.md](/Users/<owner>/Projects/ayc/docs/operations.md)

**Verification**

- `bash -n` on all touched shell scripts — exit 0.
- `bash scripts/test/footprint-guard.sh` — exit 0; all 15 PASS checks.
- `bash scripts/test/footprint.sh` — exit 0; all 5 PASS checks.
- `bash scripts/test/install-dry-run.sh` — exit 0; all 5 PASS checks.
- `bash scripts/footprint-guard.sh --report-only --json | /usr/bin/python3 -m json.tool > /dev/null` — exit 0.
- `bash scripts/footprint-guard.sh --dry-run` — exit 0:

```text
AYC footprint guard
AYC disk footprint — 2026-10-10 00:21:50 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/<owner>/Projects/ayc                            0.69       0.03      27467
worker worktrees         /Users/<owner>/Projects/ayc-wt                         0.00       0.00          0
production checkout      /Users/<owner>/Projects/ayc-deploy                     0.85       0.23      23577
run logs                 /Users/<owner>/.local/share/ayc/logs                   0.00       0.00          4
pnpm store               /Users/<owner>/Library/pnpm/store                      1.47       0.01      55226
total                                                                           3.00       0.27
Disk: /Users/<owner>/Projects/ayc — 245.11 GB volume, 92.57 GB free
wt-prune:
  Summary: would remove 0, kept 0, stale 0
leftovers: 0
reclaimed: 0.00 GB real, free space change: +0.00 GB
Result: ok
```

**Remaining risk:** A process could enter a checkout after the fresh lsof snapshot and before `rm`; the check is immediate but cannot make that interval atomic. `git diff --check` also passed.