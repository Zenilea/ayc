#!/bin/bash
# Trial round for PLAN-0002 W-006: open, three Codex workers (two content, one code),
# SIGKILL one worker's round.sh mid-run, record the guard's during report.
set -uo pipefail
export PATH="$HOME/.local/bin:$HOME/.local/share/pi-node/node-v22.23.2-darwin-arm64/bin:/usr/bin:/bin:/usr/sbin:/sbin"
M=/Users/adhitya/Projects/ayc
ROUND=2026-10-10-trial
P="$M/docs/handoff/rounds/$ROUND"
LOG="$P/trial-log.md"
cd "$HOME"
{
echo "# Trial round $ROUND log"; echo; echo "Started $(date '+%Y-%m-%d %H:%M:%S %Z') from $PWD"; echo
echo '## open (before report)'; echo '```'
bash "$M/scripts/round.sh" open "$ROUND" | sed -n '/^AYC disk footprint/,$p'
OPEN_STATUS=${PIPESTATUS[0]}
echo "open exit $OPEN_STATUS"; echo '```'
} > "$LOG" 2>&1
[ "$OPEN_STATUS" -eq 0 ] || { echo "open refused" >> "$LOG"; exit "$OPEN_STATUS"; }
worker() { # name kind prompt
  bash "$M/scripts/round.sh" worker "$ROUND" "$1" "$2" -- sh -c 'codex exec -s workspace-write --skip-git-repo-check --add-dir "$(dirname "$AYC_WORKER_OUT")" -o "$AYC_WORKER_OUT" - < "$1"' sh "$P/$3"
}
worker content-a --content content-a-prompt.md > "$M/.runs/$ROUND/content-a.launch" 2>&1 &
A=$!
worker content-b --content content-b-prompt.md > "$M/.runs/$ROUND/content-b.launch" 2>&1 &
B=$!
worker code-doctor --code code-doctor-prompt.md > "$M/.runs/$ROUND/code-doctor.launch" 2>&1 &
C=$!
sleep 90
{
echo; echo "## during (90 s in; workers $A $B $C running)"; echo '```'
ls -d "$HOME"/Projects/ayc-wt/*/apps/web/.next 2>/dev/null || echo "no apps/web/.next in any worker worktree"
bash "$M/scripts/footprint-guard.sh" --report-only --fail-on-leftovers | sed -n '/^AYC disk footprint/,$p'
echo "guard exit ${PIPESTATUS[0]}"; echo '```'
echo; echo "## SIGKILL content-a"; echo '```'
CHILD=$(pgrep -f "content-a-prompt.md" | head -1)
PGID=''
[ -n "$CHILD" ] && PGID=$(ps -o pgid= -p "$CHILD" | tr -d ' ')
echo "round.sh pid $A, worker child pid ${CHILD:-none}, pgid ${PGID:-none}"
kill -9 "$A" 2>/dev/null && echo "sent SIGKILL to round.sh $A"
[ -n "$PGID" ] && kill -9 -- -"$PGID" 2>/dev/null && echo "sent SIGKILL to worker group $PGID"
sleep 2
ls "$HOME/Projects/ayc-wt/$ROUND-content-a" >/dev/null 2>&1 && echo "content-a worktree still present (no cleanup ran)"
ls "$M/.runs/$ROUND/content-a.status" 2>/dev/null || echo "no content-a.status (cleanup skipped as expected)"
echo '```'
} >> "$LOG" 2>&1
wait "$B"; BS=$?
wait "$C"; CS=$?
{
echo; echo "## workers finished $(date '+%H:%M:%S')"; echo '```'
echo "content-b exit $BS"; echo "code-doctor exit $CS"
cat "$M/.runs/$ROUND/"*.launch
bash "$M/scripts/round.sh" status "$ROUND"
echo '```'; echo "TRIAL WORKERS DONE"
} >> "$LOG" 2>&1
