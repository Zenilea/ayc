#!/bin/zsh
# usage: start.sh <name>...  prepare each worktree, then run its Codex job; writes <name>.sid and <name>.done
export PATH="$HOME/.local/bin:$HOME/.local/node-v22.23.2/bin:$PATH"
cd /tmp/ayc-codex/r7
for n in "$@"; do
  ( cd ~/Projects/ayc-wt/r7-$n && pnpm install --frozen-lockfile --prefer-offline > /tmp/ayc-codex/r7/install-$n.log 2>&1 && pnpm --filter @ayc/db build >> /tmp/ayc-codex/r7/install-$n.log 2>&1 && pnpm --filter @ayc/tutor-bridge build >> /tmp/ayc-codex/r7/install-$n.log 2>&1
    cd /tmp/ayc-codex/r7 && ./run.sh $n > $n.done.tmp 2>&1; mv $n.done.tmp $n.done ) &
  ( for i in {1..60}; do sleep 5; grep -m1 -oE "session id: [0-9a-f-]+" /tmp/ayc-codex/r7/$n.log 2>/dev/null | awk '{print $3}' > /tmp/ayc-codex/r7/$n.sid; [ -s /tmp/ayc-codex/r7/$n.sid ] && break; done ) &
done
wait
for n in "$@"; do echo "$n: $(head -1 $n.done)"; done
