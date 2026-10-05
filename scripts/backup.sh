#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"
load_env
ROOT="$(repo_root)"
DEST="${AYC_BACKUP_DIR:-$HOME/ayc-backups}"
umask 077
mkdir -p "$DEST"

# Prefer the running app. The web process owns the embedded database, so dumping from
# it is what makes the copy consistent. Use the CLI only when curl cannot connect,
# which is the one situation where opening the database is safe.
chmod 700 "$DEST"
AYC_BIN="${AYC_BIN:-$ROOT/bin/ayc.mjs}"
if command -v curl >/dev/null 2>&1; then
  CURL_ARGS=(-sS --max-time 300 -X POST -H 'content-type: application/json' --data '{}' -w $'\n%{http_code}')
  if [ "${AUTH_MODE:-}" = tailscale ]; then
    if [ -z "${AYC_OWNER_EMAIL:-}" ]; then
      die 'AUTH_MODE=tailscale requires AYC_OWNER_EMAIL to request an app backup.'
    fi
    CURL_ARGS+=(-H "Tailscale-User-Login: $AYC_OWNER_EMAIL")
  fi
  if RESPONSE="$(curl "${CURL_ARGS[@]}" "http://127.0.0.1:${PORT:-8790}/api/backup" 2>&1)"; then
    HTTP_STATUS="${RESPONSE##*$'\n'}"
    BODY="${RESPONSE%$'\n'*}"
    if [[ "$HTTP_STATUS" =~ ^2[0-9][0-9]$ ]] && [[ "$BODY" == *'"ok":true'* ]]; then
      log "Backup taken through the running app."
      log "$BODY"
      exit 0
    fi
    if [ "$HTTP_STATUS" = 429 ]; then
      log "A recent backup already exists; skipping this run."
      exit 0
    fi
    log "The running app returned HTTP $HTTP_STATUS without a successful backup response; not opening the database."
    log "$BODY"
    exit 1
  else
    CURL_STATUS=$?
    if [ "$CURL_STATUS" -ne 7 ]; then
      log "curl failed with exit $CURL_STATUS; not opening the database because the app may still be running."
      exit 1
    fi
    log "Could not connect to the running app; falling back to the CLI."
  fi
else
  log 'curl is unavailable; not opening the database because app reachability is unknown.'
  exit 1
fi

log "Backing the database up to $DEST with the CLI"
"$AYC_BIN" backup --dir "$DEST"
