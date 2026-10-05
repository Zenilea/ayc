#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() {
  cat <<'USAGE'
Usage: scripts/install.sh [--dry-run] [--web-only | --tutor-only | --docsync-only | --backup-only | --uninstall]
Install or remove AYC LaunchAgents for the current macOS user.
USAGE
}
mode=all
dry_run=false
for arg in "$@"; do
  case "$arg" in
    --help|-h) usage; exit 0 ;;
    --dry-run) dry_run=true ;;
    --web-only) mode=web ;;
    --tutor-only) mode=tutor ;;
    --docsync-only) mode=docsync ;;
    --backup-only) mode=backup ;;
    --uninstall) mode=uninstall ;;
    *) usage >&2; exit 2 ;;
  esac
done
ROOT="$(repo_root)"
CONFIG_DIR="$HOME/.config/ayc"
DATA_DIR="$HOME/.local/share/ayc"
AGENT_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"
DOMAIN="gui/$UID_NUM"
if [ "$mode" = uninstall ]; then
  for label in ai.ayc.web ai.ayc.tutor ai.ayc.docsync ai.ayc.backup; do
    if [ "$dry_run" = true ]; then
      log "DRY RUN: launchctl bootout $DOMAIN/$label"
      log "DRY RUN: remove $AGENT_DIR/$label.plist"
      continue
    fi
    launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
    rm -f "$AGENT_DIR/$label.plist"
  done
  if [ "$dry_run" = true ]; then log 'DRY RUN: configuration and data retained.'; else log 'Removed AYC LaunchAgents; configuration and data were retained.'; fi
  exit 0
fi
ENV_FILE="$CONFIG_DIR/ayc.env"
if [ "$dry_run" = true ]; then
  log "DRY RUN: create directories $CONFIG_DIR $DATA_DIR/logs $AGENT_DIR"
  log "DRY RUN: chmod 700 $CONFIG_DIR"
  if [ ! -e "$ENV_FILE" ]; then
    log "DRY RUN: write $ENV_FILE from scripts/ayc.env.example with mode 600"
  else
    log "DRY RUN: preserve $ENV_FILE and chmod 600 $ENV_FILE"
  fi
else
  umask 077
  mkdir -p "$CONFIG_DIR" "$DATA_DIR/logs" "$AGENT_DIR"
  chmod 700 "$CONFIG_DIR"
  if [ ! -e "$ENV_FILE" ]; then
    cp "$SCRIPT_DIR/ayc.env.example" "$ENV_FILE"
    log "Created $ENV_FILE; set AYC_OWNER_EMAIL and AYC_PUBLIC_URL before using the site."
  fi
  chmod 600 "$ENV_FILE"
fi
if [ "$dry_run" = false ]; then load_env; fi
install_agent() {
  local label template target
  label="$1"
  template="$2"
  target="$AGENT_DIR/$label.plist"
  if [ "$dry_run" = true ]; then
    log "DRY RUN: write $target from launchd/$template (mode 600)"
    log "DRY RUN: launchctl bootout $DOMAIN/$label"
    log "DRY RUN: launchctl bootstrap $DOMAIN $target"
    if [ "$label" != ai.ayc.backup ]; then log "DRY RUN: launchctl kickstart -k $DOMAIN/$label"; fi
    return
  fi
  render_plist "$ROOT/launchd/$template" "$target" "$ROOT" "$DATA_DIR" "${PATH:-/usr/bin:/bin:/usr/sbin:/sbin}"
  launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
  launchctl bootstrap "$DOMAIN" "$target"
  if [ "$label" != ai.ayc.backup ]; then launchctl kickstart -k "$DOMAIN/$label"; fi
  log "Installed $label"
}
case "$mode" in
  all|web) install_agent ai.ayc.web ai.ayc.web.plist.tmpl ;;
esac
case "$mode" in
  all|tutor) install_agent ai.ayc.tutor ai.ayc.tutor.plist.tmpl ;;
esac
case "$mode" in
  all|docsync) install_agent ai.ayc.docsync ai.ayc.docsync.plist.tmpl ;;
esac
case "$mode" in
  all|backup) install_agent ai.ayc.backup ai.ayc.backup.plist.tmpl ;;
esac
