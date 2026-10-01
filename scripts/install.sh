#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() {
  cat <<'USAGE'
Usage: scripts/install.sh [--web-only | --docsync-only | --uninstall]
Install or remove AYC LaunchAgents for the current macOS user.
USAGE
}
mode=all
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  --web-only) mode=web ;;
  --docsync-only) mode=docsync ;;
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
  for label in ai.ayc.web ai.ayc.docsync; do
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
escape_sed() { printf '%s' "$1" | sed 's/[\\&|]/\\&/g'; }
render() {
  local template="$1" output="$2" escaped_root escaped_path escaped_data
  escaped_root="$(escape_sed "$ROOT")"
  escaped_path="$(escape_sed "${PATH:-/usr/bin:/bin:/usr/sbin:/sbin}")"
  escaped_data="$(escape_sed "$DATA_DIR")"
  sed -e "s|{{REPO_ROOT}}|$escaped_root|g" -e "s|{{PATH}}|$escaped_path|g" -e "s|{{DATA_DIR}}|$escaped_data|g" "$template" > "$output"
  chmod 600 "$output"
}
install_agent() {
  local label="$1" template="$2" target="$AGENT_DIR/$label.plist"
  render "$ROOT/launchd/$template" "$target"
  launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
  launchctl bootstrap "$DOMAIN" "$target"
  launchctl kickstart -k "$DOMAIN/$label"
  log "Installed $label"
}
case "$mode" in
  all|web) install_agent ai.ayc.web ai.ayc.web.plist.tmpl ;;
esac
case "$mode" in
  all|docsync) install_agent ai.ayc.docsync ai.ayc.docsync.plist.tmpl ;;
esac
