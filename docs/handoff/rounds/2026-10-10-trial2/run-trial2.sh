#!/bin/bash
# PLAN-0002 W-006, second trial: one content worker SIGKILLed cleanly mid-run, then close.
set -uo pipefail
export PATH="$HOME/.local/bin:$HOME/.local/share/pi-node/node-v22.23.2-darwin-arm64/bin:/usr/bin:/bin:/usr/sbin:/sbin"
M=/Users/adhitya/Projects/ayc; ROUND=2026-10-10-trial2; P="$M/docs/handoff/rounds/$ROUND"; LOG="$P/trial2-log.md"
cd "$HOME"
{
echo "# Trial round $ROUND log (SIGKILL rerun)"; echo; echo "Started $(date '+%Y-%m-%d %H:%M:%S %Z') from $PWD"; echo
echo '## open'; echo '```'
bash "$M/scripts/round.sh" open "$ROUND" > "$M/.runs/open-$ROUND.json" 2>&1; OPEN=$?
echo "open exit $OPEN"; /usr/bin/python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); a=d["after"]; print("before: real %.3f GB shown %.3f GB free %.2f GB, leftovers %d, exit_code %d" % (a["total_real_bytes"]/1e9, a["total_shown_bytes"]/1e9, a["disk"]["free_bytes"]/1e9, len(d["leftovers"]), d["exit_code"]))' "$M/.runs/open-$ROUND.json" 2>/dev/null || tail -3 "$M/.runs/open-$ROUND.json"
echo '```'
} > "$LOG" 2>&1
[ "$OPEN" -eq 0 ] || { echo "open refused" >> "$LOG"; exit "$OPEN"; }
bash "$M/scripts/round.sh" worker "$ROUND" content-d --content -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh "$P/content-d-prompt.md" > "$M/.runs/$ROUND/content-d.launch" 2>&1 &
A=$!
sleep 20
{
echo; echo "## SIGKILL content-d ($(date '+%H:%M:%S'), 20 s after launch)"; echo '```'
PGID=''
[ -f "$M/.runs/$ROUND/content-d.pgid" ] && PGID=$(cat "$M/.runs/$ROUND/content-d.pgid")
if [ -z "$PGID" ]; then for pid in $(pgrep -f "codex exec"); do g=$(ps -o pgid= -p "$pid" | tr -d ' '); [ "$g" != "$(ps -o pgid= -p $$ | tr -d ' ')" ] && PGID=$g && break; done; fi
MYPGID=$(ps -o pgid= -p $$ | tr -d ' ')
echo "round.sh pid $A alive: $(kill -0 $A 2>/dev/null && echo yes || echo no); worker pgid ${PGID:-none}; this script's pgid $MYPGID"
kill -9 "$A" 2>/dev/null && echo "sent SIGKILL to round.sh $A"
if [ -n "$PGID" ] && [ "$PGID" != "$MYPGID" ]; then kill -9 -- -"$PGID" 2>/dev/null && echo "sent SIGKILL to worker group $PGID"; fi
sleep 2
pgrep -fl "content-d-prompt\|codex exec" | grep -v pgrep || echo "no worker processes remain"
[ -d "$HOME/Projects/ayc-wt/$ROUND-content-d" ] && echo "content-d worktree still present"
[ -e "$M/.runs/$ROUND/content-d.status" ] && echo "content-d.status exists (unexpected)" || echo "no content-d.status: cleanup skipped after SIGKILL, as designed"
mkdir -p "$HOME/Projects/ayc-wt/$ROUND-content-d/apps/web/.next" && dd if=/dev/urandom of="$HOME/Projects/ayc-wt/$ROUND-content-d/apps/web/.next/fake-build.bin" bs=1m count=100 2>/dev/null && echo "planted 100 MiB fake .next in the killed worktree to prove close reclaims it"
echo "worktree git status:"; git -C "$HOME/Projects/ayc-wt/$ROUND-content-d" status --short | head -5
echo '```'
echo; echo '## status'; echo '```'; bash "$M/scripts/round.sh" status "$ROUND"; echo "status exit $?"; echo '```'
echo; echo '## close (first run, leftovers expected)'; echo '```'
bash "$M/scripts/round.sh" close "$ROUND" 2>&1 | grep -v '^{'; CLOSE1=${PIPESTATUS[0]}; echo "close exit $CLOSE1"
ls "$HOME/Projects/ayc-wt/$ROUND-content-d/apps/web/.next" 2>/dev/null && echo ".next still present" || echo ".next gone"
echo '```'
echo "TRIAL2 PART1 DONE"
} >> "$LOG" 2>&1
