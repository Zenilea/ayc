#!/bin/zsh
setopt nullglob
export PATH="$HOME/.local/bin:$HOME/.local/node-v22.23.2/bin:$PATH"
cd /tmp/ayc-codex/r7
typeset -A seen
for f in *.done; do seen[$f]=1; done
handed=0; i=0
while true; do
  for f in *.done; do
    [ -n "${seen[$f]}" ] && continue
    seen[$f]=1; echo "DONE $f: $(head -1 $f)"
  done
  if (( i % 10 == 0 )); then
    u=$(cd '/Users/adhitya/Claude + Obsidian/.claude/agentflow' && ~/homebrew/bin/python3 agentflow.py usage 2>/dev/null)
    left=$(echo "$u" | grep '5-hour (codex)' | grep -oE '[0-9]+% remaining' | grep -oE '^[0-9]+')
    wk=$(echo "$u" | grep 'Current week (all models)' | grep -oE '[0-9]+% used' | grep -oE '^[0-9]+')
    [ -n "$wk" ] && (( wk >= 75 )) && echo "WEEKLY $wk% used"
    if [ -n "$left" ] && (( left <= 6 )) && (( handed == 0 )); then ./handoff.sh >/dev/null 2>&1; handed=1; echo "CODEX LOW $left% left, handoff written"; fi
  fi
  grep -l -iE "usage limit|rate limit reached|You've hit your usage" *.log 2>/dev/null | while read l; do echo "LIMIT in $l"; done | sort -u > /tmp/ayc-codex/r7/.limits
  if [ -s .limits ] && ! cmp -s .limits .limits.prev; then cat .limits; cp .limits .limits.prev; fi
  i=$((i+1)); sleep 30
done
