#!/bin/zsh
# Writes ~/Projects/ayc-wt/HANDOFF.md from the live state of running Codex jobs.
out=~/Projects/ayc-wt/HANDOFF.md
r2=/tmp/ayc-codex/r7
{
echo "# AYC round 7 Codex handoff"
echo
echo "Written $(date '+%Y-%m-%d %H:%M %Z'). Main: $(git -C ~/Projects/ayc log --oneline -1)."
echo "Codex usage: $(cd '/Users/adhitya/Claude + Obsidian/.claude/agentflow' && ~/homebrew/bin/python3 agentflow.py usage 2>/dev/null | grep '5-hour (codex)' | sed 's/^ *//')"
echo
echo "If Codex is out of quota, the supervisor finishes each job below directly in its worktree, then reviews and gates it as usual (owner instruction 2026-10-06)."
echo
for p in $(pgrep -f "codex exec"); do
  args=$(ps -o args= -p $p)
  echo "$args" | grep -q "resume\|-C" || continue
  wt=$(lsof -a -p $p -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
  [ -z "$wt" ] && continue
  name=${wt##*/r7-}
  fix=$(ls -t $r2/$name-*.log 2>/dev/null | head -1)
  echo "## Job $name (pid $p)"
  echo
  echo "- Worktree: \`$wt\` on branch \`$(git -C $wt branch --show-current)\`"
  echo "- Thread id: \`$(cat $r2/$name.sid 2>/dev/null)\`"
  echo "- Current instruction file: \`$(echo ${fix##*/} | sed "s/^$name-//; s/\.log$//")\` in $r2 (original task: \`$r2/full-$name.md\`)"
  echo "- Commits ahead of main:"
  git -C $wt log --oneline main..HEAD | sed 's/^/  - /'
  echo "- Uncommitted changes:"
  git -C $wt status --short | head -30 | sed 's/^/  - /'
  echo "- Last worker activity (log tail):"
  echo '```'
  tail -25 "$fix" 2>/dev/null | cut -c1-200
  echo '```'
  echo
done
echo "## Merge queue state"
echo
echo "- Round 7 review: /tmp/ayc-review/round7.md. Specs: /tmp/ayc-codex/r7/exam-format.md, content-contract.md. Tasks: full-<name>.md."
echo "- Jobs: see /tmp/ayc-codex/r7/full-*.md."
echo "- Pending supervisor items: see the supervisor plan in /tmp/ayc-codex/r7/plan.md."
} > $out
echo "wrote $out"
