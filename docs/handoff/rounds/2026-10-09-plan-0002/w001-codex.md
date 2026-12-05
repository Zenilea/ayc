Implemented the read-only APFS footprint reporter and its fixture test.

**Changed files**

- [scripts/footprint.sh](/Users/<owner>/Projects/ayc/scripts/footprint.sh): reports shown and private sizes, target totals, and main-volume space in text or JSON.
- [scripts/test/footprint.sh](/Users/<owner>/Projects/ayc/scripts/test/footprint.sh): verifies clone, hardlink, symlink, missing-target, and read-only behavior; skips off macOS APFS.
- [scripts/test/run.sh](/Users/<owner>/Projects/ayc/scripts/test/run.sh): runs the new test after `wt-prune.sh`.

**Verification**

- `bash -n scripts/footprint.sh scripts/test/footprint.sh scripts/test/run.sh` — exit 0, no output.
- `bash scripts/test/footprint.sh` — exit 0; all five checks printed `PASS`.
- `bash scripts/footprint.sh --help` — exit 0; printed usage, size definitions, and decimal GB units.
- `time bash scripts/footprint.sh --json | /usr/bin/python3 -m json.tool > /dev/null` — exit 0; `bash scripts/footprint.sh --json  0.43s user 1.38s system 99% cpu 1.808 total`; JSON parser `0.02s user 0.01s system 1% cpu 1.809 total`.
- `bash scripts/footprint.sh` — exit 0:
  ```text
  AYC disk footprint — 2026-10-09 23:46:11 EDT
  Target                   Path                                               Shown GB    Real GB      Files  Status
  main checkout            /Users/<owner>/Projects/ayc                            0.68       0.60      27566
  worker worktrees         /Users/<owner>/Projects/ayc-wt                         0.00       0.00          0
  production checkout      /Users/<owner>/Projects/ayc-deploy                     0.85       0.23      23577
  run logs                 /Users/<owner>/.local/share/ayc/logs                   0.00       0.00          4
  pnpm store               /Users/<owner>/Library/pnpm/store                      1.47       0.01      55226
  total                                                                           3.00       0.84
  Disk: /Users/<owner>/Projects/ayc — 245.11 GB volume, 88.88 GB free
  ```
- `git diff --check -- scripts/test/run.sh` — exit 0.

**Remaining risk:** the plan’s separate 1 GB file versus `df` comparison remains unverified. No blockers; the in-progress plan edit and other unrelated files were left untouched.