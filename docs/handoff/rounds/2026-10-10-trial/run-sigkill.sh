#!/bin/bash
# Second part of the W-006 trial: a fourth content worker, SIGKILLed about 25 s into its Codex run.
set -uo pipefail
export PATH="$HOME/.local/bin:$HOME/.local/share/pi-node/node-v22.23.2-darwin-arm64/bin:/usr/bin:/bin:/usr/sbin:/sbin"
M=/Users/<owner>/Projects/ayc; ROUND=2026-10-10-trial; P="$M/docs/handoff/rounds/$ROUND"; LOG="$P/trial-log.md"
cd "$HOME"
bash "$M/scripts/round.sh" worker "$ROUND" content-c --content -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh "$P/content-c-prompt.md" > "$M/.runs/$ROUND/content-c.launch" 2>&1 &
A=$!
sleep 25
{
echo; echo "## SIGKILL content-c ($(date '+%H:%M:%S'), 25 s after launch)"; echo '```'
CHILD=$(pgrep -f "content-c-prompt.md" | head -1); PGID=''
[ -n "$CHILD" ] && PGID=$(ps -o pgid= -p "$CHILD" | tr -d ' ')
echo "round.sh pid $A alive: $(kill -0 $A 2>/dev/null && echo yes || echo no); worker child pid ${CHILD:-none}, pgid ${PGID:-none}"
kill -9 "$A" 2>/dev/null && echo "sent SIGKILL to round.sh $A"
[ -n "$PGID" ] && kill -9 -- -"$PGID" 2>/dev/null && echo "sent SIGKILL to worker group $PGID"
sleep 2
pgrep -fl "content-c-prompt" | grep -v pgrep || echo "no worker processes remain"
[ -d "$HOME/Projects/ayc-wt/$ROUND-content-c" ] && echo "content-c worktree still present"
[ -e "$M/.runs/$ROUND/content-c.status" ] && echo "content-c.status exists (unexpected)" || echo "no content-c.status: cleanup skipped, as expected after SIGKILL"
[ -e "$P/content-c.md" ] && echo "content-c.md exists" || echo "no content-c.md output"
git -C "$HOME/Projects/ayc-wt/$ROUND-content-c" status --short | head -5
echo '```'; echo "SIGKILL PART DONE"
} >> "$LOG" 2>&1
