# Trial round 2026-10-10-trial2 log (SIGKILL rerun)

Started 2026-10-10 02:46:41 EDT from /Users/<owner>

## open
```
open exit 0
{"before": {"generated_at": "2026-10-10T02:46:42-04:00", "targets": [{"label": "main checkout", "path": "/Users/<owner>/Projects/ayc", "exists": true, "shown_bytes": 707538944, "real_bytes": 53039104, "files": 27386, "skipped": 0}, {"label": "worker worktrees", "path": "/Users/<owner>/Projects/ayc-wt", "exists": true, "shown_bytes": 0, "real_bytes": 0, "files": 0, "skipped": 0}, {"label": "production checkout", "path": "/Users/<owner>/Projects/ayc-deploy", "exists": true, "shown_bytes": 849743872, "real_bytes": 234893312, "files": 23577, "skipped": 0}, {"label": "run logs", "path": "/Users/<owner>/.local/share/ayc/logs", "exists": true, "shown_bytes": 32768, "real_bytes": 32768, "files": 4, "skipped": 0}, {"label": "pnpm store", "path": "/Users/<owner>/Library/pnpm/store", "exists": true, "shown_bytes": 1465585664, "real_bytes": 5468160, "files": 55226, "skipped": 0}], "total_shown_bytes": 3022901248, "total_real_bytes": 293433344, "disk": {"path": "/Users/<owner>/Projects/ayc", "size_bytes": 245107195904, "free_bytes": 92594933760}}, "after": {"generated_at": "2026-10-10T02:46:44-04:00", "targets": [{"label": "main checkout", "path": "/Users/<owner>/Projects/ayc", "exists": true, "shown_bytes": 707538944, "real_bytes": 53039104, "files": 27386, "skipped": 0}, {"label": "worker worktrees", "path": "/Users/<owner>/Projects/ayc-wt", "exists": true, "shown_bytes": 0, "real_bytes": 0, "files": 0, "skipped": 0}, {"label": "production checkout", "path": "/Users/<owner>/Projects/ayc-deploy", "exists": true, "shown_bytes": 849743872, "real_bytes": 234893312, "files": 23577, "skipped": 0}, {"label": "run logs", "path": "/Users/<owner>/.local/share/ayc/logs", "exists": true, "shown_bytes": 32768, "real_bytes": 32768, "files": 4, "skipped": 0}, {"label": "pnpm store", "path": "/Users/<owner>/Library/pnpm/store", "exists": true, "shown_bytes": 1465585664, "real_bytes": 5468160, "files": 55226, "skipped": 0}], "total_shown_bytes": 3022901248, "total_real_bytes": 293433344, "disk": {"path": "/Users/<owner>/Projects/ayc", "size_bytes": 245107195904, "free_bytes": 92594896896}}, "candidates": [], "wt_prune": ["Summary: would remove 0, kept 0, stale 0"], "leftovers": [], "reclaimed_real_bytes": 0, "free_change_bytes": -36864, "budget": {"real_gb": 8.0, "free_gb": 40.0, "shown_gb": 20.0, "blocks": [], "warnings": []}, "exit_code": 0}
round 2026-10-10-trial2 open
```

## SIGKILL content-d (02:47:04, 20 s after launch)
```
round.sh pid 44475 alive: yes; worker pgid 44585; this script's pgid 44284
sent SIGKILL to round.sh 44475
sent SIGKILL to worker group 44585
docs/handoff/rounds/2026-10-10-trial2/run-trial2.sh: line 40: 44475 Killed: 9               bash "$M/scripts/round.sh" worker "$ROUND" content-d --content -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh "$P/content-d-prompt.md" > "$M/.runs/$ROUND/content-d.launch" 2>&1
no worker processes remain
content-d worktree still present
no content-d.status: cleanup skipped after SIGKILL, as designed
planted 100 MiB fake .next in the killed worktree to prove close reclaims it
worktree git status:
 M packages/content/courses/physics-1/units/1/topics/1.2.yaml
```

## status
```
round.json: present
close.json: absent
worktree: /Users/<owner>/Projects/ayc-wt/2026-10-10-trial2-content-d
worker statuses: none
status exit 0
```

## close (first run, leftovers expected)
```
keep /Users/<owner>/Projects/ayc-wt/2026-10-10-trial2-content-d: uncommitted changes
Summary: removed 0, kept 1, stale 0
kept /Users/<owner>/Projects/ayc-wt/2026-10-10-trial2-content-d: uncommitted changes
round 2026-10-10-trial2 closed, kept 1
close exit 4
.next gone
```
TRIAL2 PART1 DONE

## hand cleanup of the killed worker (02:47:43)
```
 1 file changed, 1 insertion(+), 1 deletion(-)
discarded the interrupted edit with git checkout -- .
(clean)
```

## close (second run)
```
Deleted branch 2026-10-10-trial2/content-d (was 6e1ffb22).
remove /Users/<owner>/Projects/ayc-wt/2026-10-10-trial2-content-d (branch 2026-10-10-trial2/content-d, 0 ignored paths)
Summary: removed 1, kept 0, stale 0
round 2026-10-10-trial2 closed, kept 0
close exit 0
```

## after
```
{
  "time": "2026-10-10T06:47:49.853110+00:00",
  "kept_worktrees": [],
  "measurement": {
    "real_bytes": 293613568,
    "shown_bytes": 3023081472,
    "free_bytes": 92577296384
  }
}
real before 0.293 GB, after 0.294 GB, difference +0.000 GB (limit 0.2 GB): within
AYC footprint guard
main checkout            /Users/<owner>/Projects/ayc                            0.71       0.05      27412  
worker worktrees         /Users/<owner>/Projects/ayc-wt                         0.00       0.00          0  
production checkout      /Users/<owner>/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/<owner>/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/<owner>/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.02       0.29
Disk: /Users/<owner>/Projects/ayc — 245.11 GB volume, 92.58 GB free
wt-prune:
  Summary: would remove 0, kept 0, stale 0
leftovers: 0
reclaimed: 0.00 GB real, free space change: -0.00 GB
Result: ok
guard exit 0
/Users/<owner>/Projects/ayc b427a908 [main]
ayc-r2-footprint-guard.log
ayc-r2-wt-prune.log
round-test.out
round-test2.out
run-trial.nohup
run-trial2.nohup
t-round.out
```
TRIAL2 DONE
