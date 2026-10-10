# W-003 evidence: footprint guard on the Mini

Run 2026-10-10 00:07:45 EDT by the supervisor from the vault directory (outside every checkout). Fixture: throwaway worktree /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe with 500 MiB of random data in apps/web/.next. No other worktrees existed.

```
df avail KB before: 90207748
--- guard --dry-run ---
AYC footprint guard
AYC disk footprint — 2026-10-10 00:07:49 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/adhitya/Projects/ayc                            0.69       0.03      27472  
worker worktrees         /Users/adhitya/Projects/ayc-wt                         0.53       0.53       1120  
production checkout      /Users/adhitya/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/adhitya/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/adhitya/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.54       0.81
Disk: /Users/adhitya/Projects/ayc — 245.11 GB volume, 92.37 GB free
[dry-run] delete /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe/apps/web/.next: 0.52 GB
wt-prune:
  [dry-run] remove /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe (branch 2026-10-10/guardprobe)
  Summary: would remove 1, kept 0, stale 0
leftovers: 1
reclaimed: 0.00 GB real, free space change: -0.00 GB
Result: leftovers
dry-run exit 0
--- guard --fail-on-leftovers (real run) ---
AYC footprint guard
AYC disk footprint — 2026-10-10 00:07:52 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/adhitya/Projects/ayc                            0.69       0.03      27472  
worker worktrees         /Users/adhitya/Projects/ayc-wt                         0.01       0.01       1119  
production checkout      /Users/adhitya/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/adhitya/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/adhitya/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.01       0.28
Disk: /Users/adhitya/Projects/ayc — 245.11 GB volume, 92.89 GB free
delete /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe/apps/web/.next: 0.52 GB
wt-prune:
  [dry-run] remove /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe (branch 2026-10-10/guardprobe)
  Summary: would remove 1, kept 0, stale 0
leftovers: 1
reclaimed: 0.52 GB real, free space change: +0.52 GB
LEFTOVERS: 1 worker worktree(s) remain
Result: leftovers
guard exit 3
df avail KB after: 90714940
df change bytes: 519364608  (500 MiB = 524288000)
total 96
drwxr-xr-x  18 adhitya  staff   576 Oct 10 00:07 .
drwxr-xr-x   4 adhitya  staff   128 Oct 10 00:07 ..
--- wt-prune removes the clean probe worktree ---
Deleted branch 2026-10-10/guardprobe (was 97a3bdb2).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe (branch 2026-10-10/guardprobe)
Summary: removed 1, kept 0, stale 0
wt-prune exit 0
/Users/adhitya/Projects/ayc 97a3bdb2 [main]
```

Reclaimed reported 0.52 GB (524288000 B expected); df change 519364608 B, within 1%. Full runner: 50 PASS, exit 0. Prettier: docs/operations.md clean.
Codex thread for W-003: 01a123ef-e904-7720-8118-ed06672b4400

## Re-run with the final script after review rounds 1-4 (2026-10-10 00:41:37 EDT)

```
df avail KB before: 90183388
AYC footprint guard
delete /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe2/apps/web/.next: 0.52 GB
wt-prune:
  [dry-run] remove /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe2 (branch 2026-10-10/guardprobe2)
  Summary: would remove 1, kept 0, stale 0
leftovers: 1
reclaimed: 0.52 GB real, free space change: +0.52 GB
LEFTOVERS: 1 worker worktree(s) remain
Result: leftovers
guard exit 
df avail KB after: 90692448
df change bytes: 521277440  (500 MiB = 524288000)
.next removed
Deleted branch 2026-10-10/guardprobe2 (was 97a3bdb2).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-guardprobe2 (branch 2026-10-10/guardprobe2)
Summary: removed 1, kept 0, stale 0
/Users/adhitya/Projects/ayc 97a3bdb2 [main]
```
