#!/bin/bash
# Part 2: the orchestrator discards the interrupted worker's uncommitted edit by hand, then closes again.
set -uo pipefail
export PATH="$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
M=/Users/adhitya/Projects/ayc; ROUND=2026-10-10-trial2; P="$M/docs/handoff/rounds/$ROUND"; LOG="$P/trial2-log.md"; WT="$HOME/Projects/ayc-wt/$ROUND-content-d"
cd "$HOME"
{
echo; echo "## hand cleanup of the killed worker ($(date '+%H:%M:%S'))"; echo '```'
git -C "$WT" diff --stat | tail -1
git -C "$WT" checkout -- . && echo "discarded the interrupted edit with git checkout -- ."
git -C "$WT" status --short | head -3; echo "(clean)"
echo '```'
echo; echo '## close (second run)'; echo '```'
bash "$M/scripts/round.sh" close "$ROUND" 2>&1 | grep -v '^{'; CLOSE2=${PIPESTATUS[0]}; echo "close exit $CLOSE2"
echo '```'
echo; echo '## after'; echo '```'
cat "$M/.runs/$ROUND/close.json"
/usr/bin/python3 - "$M/.runs/$ROUND/round.json" "$M/.runs/$ROUND/close.json" <<'PY'
import json, sys
b = json.load(open(sys.argv[1]))["measurement"]; a = json.load(open(sys.argv[2]))["measurement"]
d = (a["real_bytes"] - b["real_bytes"]) / 1e9
print("real before %.3f GB, after %.3f GB, difference %+.3f GB (limit 0.2 GB): %s" % (b["real_bytes"]/1e9, a["real_bytes"]/1e9, d, "within" if abs(d) <= 0.2 else "OUTSIDE"))
PY
bash "$M/scripts/footprint-guard.sh" --fail-on-leftovers | grep -v "^Target\|^AYC disk"; echo "guard exit ${PIPESTATUS[0]}"
git -C "$M" worktree list; ls "$HOME/Projects/ayc-wt" 2>&1; ls /tmp | grep -i "ayc\|round\|trial" || echo "nothing of ours in /tmp"
echo '```'; echo "TRIAL2 DONE"
} >> "$LOG" 2>&1
