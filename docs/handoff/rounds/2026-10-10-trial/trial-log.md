# Trial round 2026-10-10-trial log

Started 2026-10-10 01:31:04 EDT from /Users/adhitya

## open (before report)
```
open exit 0
```

## during (90 s in; workers 29379 29380 29382 running)
```
no apps/web/.next in any worker worktree
AYC disk footprint — 2026-10-10 01:32:43 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/adhitya/Projects/ayc                            0.69       0.04      27346  
worker worktrees         /Users/adhitya/Projects/ayc-wt                         0.69       0.03      29500  
production checkout      /Users/adhitya/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/adhitya/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/adhitya/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.70       0.31
Disk: /Users/adhitya/Projects/ayc — 245.11 GB volume, 92.80 GB free
wt-prune:
  [dry-run] keep /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-code-doctor: 1 commits not in main
  [dry-run] keep /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-a: 1 commits not in main
  [dry-run] keep /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-b: 1 commits not in main
  Summary: would remove 0, kept 3, stale 0
leftovers: 3
reclaimed: 0.00 GB real, free space change: -0.00 GB
LEFTOVERS: 3 worker worktree(s) remain
Result: leftovers
guard exit 3
```

## SIGKILL content-a
```
round.sh pid 29379, worker child pid none, pgid none
content-a worktree still present (no cleanup ran)
/Users/adhitya/Projects/ayc/.runs/2026-10-10-trial/content-a.status
```

## workers finished 01:32:45
```
content-b exit 0
code-doctor exit 0
Preparing worktree (new branch '2026-10-10-trial/code-doctor')
HEAD is now at 8648cdf7 ops: add scripts/round.sh so rounds create, run and tear down worker worktrees (PLAN-0002 W-005)
worker code-doctor exit 0, output /Users/adhitya/Projects/ayc/docs/handoff/rounds/2026-10-10-trial/code-doctor.md
Preparing worktree (new branch '2026-10-10-trial/content-a')
HEAD is now at 8648cdf7 ops: add scripts/round.sh so rounds create, run and tear down worker worktrees (PLAN-0002 W-005)
worker content-a exit 0, output /Users/adhitya/Projects/ayc/docs/handoff/rounds/2026-10-10-trial/content-a.md
Preparing worktree (new branch '2026-10-10-trial/content-b')
HEAD is now at 8648cdf7 ops: add scripts/round.sh so rounds create, run and tear down worker worktrees (PLAN-0002 W-005)
worker content-b exit 0, output /Users/adhitya/Projects/ayc/docs/handoff/rounds/2026-10-10-trial/content-b.md
round.json: present
close.json: absent
worktree: /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-code-doctor
worktree: /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-a
worktree: /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-b
worker status code-doctor:
exit_status=0
start=2026-10-10T05:31:09.594250+00:00
end=2026-10-10T05:31:52.552540+00:00
worktree=/Users/adhitya/Projects/ayc-wt/2026-10-10-trial-code-doctor
worker status content-a:
exit_status=0
start=2026-10-10T05:31:09.594254+00:00
end=2026-10-10T05:32:02.205070+00:00
worktree=/Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-a
worker status content-b:
exit_status=0
start=2026-10-10T05:31:09.591144+00:00
end=2026-10-10T05:31:50.446240+00:00
worktree=/Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-b
```
TRIAL WORKERS DONE

## SIGKILL content-c (01:33:41, 25 s after launch)
```
round.sh pid 30376 alive: yes; worker child pid 30376, pgid 30369
sent SIGKILL to round.sh 30376

## close (01:37:14, after merging all four worker branches with --no-ff)
```
Deleted branch 2026-10-10-trial/code-doctor (was 94fbaec2).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-code-doctor (branch 2026-10-10-trial/code-doctor)
Deleted branch 2026-10-10-trial/content-a (was 19853d0f).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-a (branch 2026-10-10-trial/content-a)
Deleted branch 2026-10-10-trial/content-b (was 3d12ad75).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-b (branch 2026-10-10-trial/content-b)
Deleted branch 2026-10-10-trial/content-c (was 72c4ccb5).
remove /Users/adhitya/Projects/ayc-wt/2026-10-10-trial-content-c (branch 2026-10-10-trial/content-c)
Summary: removed 4, kept 0, stale 0
round 2026-10-10-trial closed, kept 0
close exit 
```

## after
```
{
  "time": "2026-10-10T05:37:19.433308+00:00",
  "kept_worktrees": [],
  "measurement": {
    "real_bytes": 279584768,
    "shown_bytes": 3009056768,
    "free_bytes": 92816388096
  }
}
AYC footprint guard
main checkout            /Users/adhitya/Projects/ayc                            0.69       0.04      27353  
worker worktrees         /Users/adhitya/Projects/ayc-wt                         0.00       0.00          0  
production checkout      /Users/adhitya/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/adhitya/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/adhitya/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.01       0.28
Disk: /Users/adhitya/Projects/ayc — 245.11 GB volume, 92.82 GB free
wt-prune:
  Summary: would remove 0, kept 0, stale 0
leftovers: 0
reclaimed: 0.00 GB real, free space change: -0.00 GB
Result: ok
guard exit 
/Users/adhitya/Projects/ayc abf052d8 [main]
```
