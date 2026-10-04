#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"
load_env
ROOT="$(repo_root)"
DEST="${AYC_BACKUP_DIR:-$HOME/ayc-backups}"
mkdir -p "$DEST"

# Prefer the running app. The web process owns the embedded database, so dumping from
# it is what makes the copy consistent. The CLI path is only for when the app is
# stopped, which is the one situation where opening the database is safe.
if command -v curl >/dev/null 2>&1; then
  if RESPONSE="$(curl -sS --max-time 300 -X POST "http://127.0.0.1:${PORT:-8790}/api/backup" 2>&1)"; then
    case "$RESPONSE" in
      *'"ok":true'*)
        log "Backup taken through the running app into $DEST"
        log "$RESPONSE"
        exit 0
        ;;
      *)
        log "The running app refused the backup; falling back to the CLI."
        log "$RESPONSE"
        ;;
    esac
  else
    log "Could not reach the running app; falling back to the CLI."
  fi
fi

log "Backing the database up to $DEST with the CLI"
"$ROOT/bin/ayc.mjs" backup --dir "$DEST"