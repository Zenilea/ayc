#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() { printf 'Usage: scripts/doc-sync.sh [--dry-run]\n'; }
dry_run=0
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  --dry-run) dry_run=1 ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { usage >&2; exit 2; }
load_env
[ -n "${AYC_VAULT_DIR:-}" ] || { log 'AYC_VAULT_DIR is empty; skipping doc sync.'; exit 0; }
ROOT="$(repo_root)"
VAULT="$AYC_VAULT_DIR"
LOG_FILE="$VAULT/Projects/AYC/AYC Log.md"
DOC_FILE="$VAULT/Projects/AYC/AYC.md"
TODAY="$(date +%F)"
if git -C "$ROOT" rev-parse --verify main >/dev/null 2>&1 && git -C "$ROOT" rev-parse --verify origin/main >/dev/null 2>&1; then
  AHEAD="$(git -C "$ROOT" rev-list --count origin/main..main)"
else
  AHEAD=0
fi
if [ "$AHEAD" -gt 0 ]; then
  if [ "$dry_run" -eq 1 ]; then log "DRY RUN 1/3: would push main to origin (main is $AHEAD commit(s) ahead)."
  else log "1/3: pushing main to origin"; git -C "$ROOT" push origin main; fi
else
  log '1/3: main has no commits to push.'
fi
if [ ! -f "$LOG_FILE" ] || ! grep -Eq "^## $TODAY([[:space:]]|$)" "$LOG_FILE"; then
  COMMITS="$(git -C "$ROOT" log --since=midnight --format='- %s' 2>/dev/null || true)"
  [ -n "$COMMITS" ] || COMMITS='- no commits'
  load_env
  if "$ROOT/bin/ayc.mjs" doctor >/dev/null 2>&1; then
    DOCTOR='PASS'
  else
    DOCTOR='FAIL (run ayc doctor for details)'
  fi
  ENTRY="## $TODAY
$COMMITS
- doctor: $DOCTOR"
  if [ "$dry_run" -eq 1 ]; then
    log "DRY RUN 2/3: would append today's entry to $LOG_FILE:"
    printf '%s\n' "$ENTRY"
  else
    mkdir -p "$(dirname "$LOG_FILE")"
    printf '\n%s\n' "$ENTRY" >> "$LOG_FILE"
    log "2/3: appended today's entry to $LOG_FILE"
  fi
else
  log "2/3: today's heading already exists in $LOG_FILE."
fi
STAMP="$(date '+%Y-%m-%d %H:%M')"
if [ "$dry_run" -eq 1 ]; then
  log "DRY RUN 3/3: would set Last synced: $STAMP in $DOC_FILE."
else
  if [ -f "$DOC_FILE" ]; then
    TMP_DOC="$(mktemp "$(dirname "$DOC_FILE")/.ayc.XXXXXX")"
    if grep -q '^Last synced:' "$DOC_FILE"; then
      sed "s/^Last synced:.*/Last synced: $STAMP/" "$DOC_FILE" > "$TMP_DOC"
    else
      cat "$DOC_FILE" > "$TMP_DOC"
      printf '\nLast synced: %s\n' "$STAMP" >> "$TMP_DOC"
    fi
    mv "$TMP_DOC" "$DOC_FILE"
  else
    log "2/3: missing $LOG_FILE; cannot create project note at $DOC_FILE."
  fi
  log "3/3: updated Last synced in $DOC_FILE."
fi
