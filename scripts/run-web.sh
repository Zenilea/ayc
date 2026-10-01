#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"
ROOT="$(repo_root)"
load_env
export HOSTNAME=127.0.0.1
export PORT="${PORT:-8790}"
COMMIT_FILE="$HOME/.config/ayc/commit"
if [ -f "$COMMIT_FILE" ]; then export AYC_COMMIT="$(cat "$COMMIT_FILE")"; fi
cd "$ROOT/apps/web"
exec node .next/standalone/apps/web/server.js
