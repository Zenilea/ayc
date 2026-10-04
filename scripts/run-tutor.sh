#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"
ROOT="$(repo_root)"
load_env
DIST="$ROOT/apps/tutor-bridge/dist/index.js"
if [ ! -f "$DIST" ]; then
  log "The tutor bridge is not built. Run: pnpm --filter @ayc/tutor-bridge build"
  exit 1
fi
cd "$ROOT/apps/tutor-bridge"
exec node --enable-source-maps "$DIST"