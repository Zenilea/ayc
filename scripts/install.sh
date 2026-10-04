#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() {
  cat <<'USAGE'
Usage: scripts/install.sh [--web-only | --tutor-only | --docsync-only | --backup-only | --uninstall]
Install or remove AYC LaunchAgents for the current macOS user.
USAGE
}
mode=all
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  --web-only) mode=web ;;
  --tutor-only) mode=tutor ;;
  --docsync-only) mode=docsync ;;
  --backup-only) mode=backup ;;
  --uninstall) mode=uninstall ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { usage >&2; exit 2; }
ROOT="$(repo_root)"
CONFIG_DIR="$HOME/.config/ayc"
DATA_DIR="$HOME/.local/share/ayc"
AGENT_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"
DOMAIN="gui/$UID_NUM"
if [ "$mode" = uninstall ]; then
  for label in ai.ayc.web ai.ayc.tutor ai.ayc.docsync ai.ayc.backup; do
    launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
    rm -f "$AGENT_DIR/$label.plist"
  done
  log "Removed AYC LaunchAgents; configuration and data were retained."
  exit 0
fi
mkdir -p "$CONFIG_DIR" "$DATA_DIR/logs" "$AGENT_DIR"
chmod 700 "$CONFIG_DIR"
ENV_FILE="$CONFIG_DIR/ayc.env"
if [ ! -e "$ENV_FILE" ]; then
  cp "$SCRIPT_DIR/ayc.env.example" "$ENV_FILE"
  log "Created $ENV_FILE; set AYC_OWNER_EMAIL and AYC_PUBLIC_URL before using the site."
fi
chmod 600 "$ENV_FILE"
load_env
install_agent() {
  local label
  local template
  local target
  label="$1"
  template="$2"
  target="$AGENT_DIR/$label.plist"
  render_plist "$ROOT/launchd/$template" "$target" "$ROOT" "$DATA_DIR" "${PATH:-/usr/bin:/bin:/usr/sbin:/sbin}"
  launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
  launchctl bootstrap "$DOMAIN" "$target"
  launchctl kickstart -k "$DOMAIN/$label"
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
