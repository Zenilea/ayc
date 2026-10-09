#!/bin/zsh
# usage: run.sh <name>
n=$1
export PATH="$HOME/.local/bin:$HOME/.local/node-v22.23.2/bin:$PATH"
cd /tmp/ayc-codex/r7
codex exec -C ~/Projects/ayc-wt/r7-$n -s workspace-write --skip-git-repo-check -o /tmp/ayc-codex/r7/$n-out.md - < /tmp/ayc-codex/r7/full-$n.md > /tmp/ayc-codex/r7/$n.log 2>&1
echo "codex $n exit $?"
tail -3 /tmp/ayc-codex/r7/$n.log
