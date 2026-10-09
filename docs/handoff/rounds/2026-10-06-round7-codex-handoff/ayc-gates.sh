#!/bin/bash
# Usage: ayc-gates.sh <checkout dir> [e2e-workers]. Runs every AYC gate from clean; one summary line per gate.
set -u
DIR="$1"; WORKERS="${2:-}"
export PATH="$HOME/.local/node-v22.23.2/bin:$PATH"
cd "$DIR" || exit 2
LOG="/tmp/ayc-gates-$(basename "$DIR")"; mkdir -p "$LOG"
rm -rf apps/tutor-bridge/dist packages/db/dist apps/web/.next
run() { local name="$1"; shift; if "$@" > "$LOG/$name.log" 2>&1; then echo "PASS $name"; else echo "FAIL $name (see $LOG/$name.log)"; tail -25 "$LOG/$name.log" | grep -vE '^\s*$' | tail -12; fi; }
run format pnpm format:check
run lint pnpm lint
run typecheck pnpm typecheck
run test pnpm test
run content pnpm content:check
run visual python3 scripts/check-visual-patterns.py
run build pnpm build
until mkdir /tmp/ayc-e2e.lock 2>/dev/null; do sleep 10; done; trap 'rmdir /tmp/ayc-e2e.lock 2>/dev/null' EXIT
if [ -n "$WORKERS" ]; then run e2e env CI=true pnpm --filter @ayc/web exec playwright test --workers="$WORKERS" --reporter=line; else run e2e env CI=true pnpm e2e; fi
rmdir /tmp/ayc-e2e.lock 2>/dev/null
grep -hE "Tests +[0-9]+ passed|[0-9]+ passed|[0-9]+ failed|[0-9]+ flaky" "$LOG/test.log" "$LOG/e2e.log" 2>/dev/null | grep -vE "^\[WebServer\]" | tail -12
