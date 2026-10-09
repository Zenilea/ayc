#!/bin/zsh
# usage: fix-run.sh <name> <fixfile>
n=$1; fx=$2
export PATH="$HOME/.local/bin:$HOME/.local/node-v22.23.2/bin:$PATH"
sid=$(cat /tmp/ayc-codex/r7/$n.sid)
cd ~/Projects/ayc-wt/r7-$n
codex exec resume $sid -c sandbox_mode='"workspace-write"' --skip-git-repo-check -o /tmp/ayc-codex/r7/$n-out.md - < /tmp/ayc-codex/r7/$fx > /tmp/ayc-codex/r7/$n-$fx.log 2>&1
echo "codex $n $fx exit $?"; tail -3 /tmp/ayc-codex/r7/$n-$fx.log
