# W-001 evidence: footprint.sh on the Mini, 1 GB df check

Run 2026-10-09 23:47:30 EDT by the supervisor outside any sandbox.

```
before: df avail KB=86806180 real_total_bytes=842334208
with 1000 MiB file in ~/Projects/ayc-wt: df avail KB=85763132 real_total_bytes=1897201664
after removal: df avail KB=86793248 real_total_bytes=842334208
add: df change 1068081152 B, real change 1054867456 B, ratio 0.988
remove: df change -1054838784 B, real change 1054867456 B, ratio -1.000
within 10%: True (add |0.988-1| = 1.2%, remove |1.000-1| = 0.0%; the first run of this line printed False because the removal delta was compared with the wrong sign, corrected by hand from the numbers above)

Full report after the check:
AYC disk footprint — 2026-10-09 23:47:39 EDT
Target                   Path                                               Shown GB    Real GB      Files  Status
main checkout            /Users/<owner>/Projects/ayc                            0.68       0.60      27568  
worker worktrees         /Users/<owner>/Projects/ayc-wt                         0.00       0.00          0  
production checkout      /Users/<owner>/Projects/ayc-deploy                     0.85       0.23      23577  
run logs                 /Users/<owner>/.local/share/ayc/logs                   0.00       0.00          4  
pnpm store               /Users/<owner>/Library/pnpm/store                      1.47       0.01      55226  
total                                                                           3.00       0.84
Disk: /Users/<owner>/Projects/ayc — 245.11 GB volume, 88.88 GB free
```

Codex thread for W-001: 01a123e9-6a3c-7a11-9b2d-10a65c238adb
