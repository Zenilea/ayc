#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() {
  cat <<'USAGE'
Usage: scripts/install.sh [--dry-run] [--relocate] [--web-only | --tutor-only | --docsync-only | --backup-only | --footprint-only | --uninstall]
Install or remove AYC LaunchAgents for the current macOS user.
USAGE
}
mode=all
dry_run=false
relocate=false
for arg in "$@"; do
  case "$arg" in
    --help|-h) usage; exit 0 ;;
    --dry-run) dry_run=true ;;
    --relocate) relocate=true ;;
    --web-only) mode=web ;;
    --tutor-only) mode=tutor ;;
    --docsync-only) mode=docsync ;;
    --backup-only) mode=backup ;;
    --footprint-only) mode=footprint ;;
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
  for label in ai.ayc.web ai.ayc.tutor ai.ayc.docsync ai.ayc.backup ai.ayc.footprint; do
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
if [ -d "$AGENT_DIR" ]; then
  while IFS= read -r plist; do
    [ -n "$plist" ] || continue
    installed_root="$(/usr/bin/sed -n '/<key>WorkingDirectory<\/key>/{
      s#.*<key>WorkingDirectory</key>[[:space:]]*<string>\(.*\)</string>.*#\1#p
      t
      n
      s#.*<string>\(.*\)</string>.*#\1#p
    }' "$plist")"
    [ -n "$installed_root" ] || continue
    if [ "$installed_root" != "$ROOT" ] && [ "$relocate" = false ]; then
      die "LaunchAgent $plist points to $installed_root, but this checkout is $ROOT. Pass --relocate to move the installed agents."
    fi
  done < <(find "$AGENT_DIR" -maxdepth 1 -type f -name 'ai.ayc.*.plist' -print)
fi
ENV_FILE="$CONFIG_DIR/ayc.env"
if [ "$dry_run" = true ]; then
  log "DRY RUN: create directories $CONFIG_DIR $DATA_DIR/logs $AGENT_DIR"
  log "DRY RUN: chmod 700 $CONFIG_DIR $DATA_DIR $DATA_DIR/logs"
  log "DRY RUN: remove group and other permissions recursively under $DATA_DIR"
  if [ ! -e "$ENV_FILE" ]; then
    log "DRY RUN: write $ENV_FILE from scripts/ayc.env.example with mode 600"
  else
    log "DRY RUN: preserve $ENV_FILE and chmod 600 $ENV_FILE"
  fi
else
  umask 077
  mkdir -p "$CONFIG_DIR" "$DATA_DIR/logs" "$AGENT_DIR"
  chmod 700 "$CONFIG_DIR" "$DATA_DIR" "$DATA_DIR/logs"
  if [ -d "$DATA_DIR" ]; then find "$DATA_DIR" ! -type l -exec chmod go-rwx {} +; fi
  if [ ! -e "$ENV_FILE" ]; then
    cp "$SCRIPT_DIR/ayc.env.example" "$ENV_FILE"
    log "Created $ENV_FILE; set AYC_OWNER_EMAIL and AYC_PUBLIC_URL before using the site."
  fi
  chmod 600 "$ENV_FILE"
fi
secret_missing=true
if [ -f "$ENV_FILE" ]; then
  env_secret="$(sed -n 's/^AYC_TUTOR_SECRET=//p' "$ENV_FILE" | tail -n 1 | sed -E "s/^[[:space:]]*['\"]?//;s/['\"]?[[:space:]]*$//;s/^[[:space:]]+//;s/[[:space:]]+$//")"
  if [ "${#env_secret}" -ge 32 ]; then secret_missing=false; fi
fi
secret_generated=false
if [ "$secret_missing" = true ]; then
  secret_generated=true
  if [ "$dry_run" = true ]; then
    log "DRY RUN: generate a 64-character AYC_TUTOR_SECRET in $ENV_FILE"
  else
    new_secret="$(openssl rand -hex 32)"
    temp_env="$(mktemp "$CONFIG_DIR/.ayc.env.XXXXXX")"
    awk -v secret="AYC_TUTOR_SECRET=$new_secret" '
      /^AYC_TUTOR_SECRET=/ { if (!replaced) print secret; replaced=1; next }
      { print }
      END { if (!replaced) print secret }
    ' "$ENV_FILE" > "$temp_env"
    chmod 600 "$temp_env"
    mv "$temp_env" "$ENV_FILE"
    unset new_secret env_secret
    log "Generated AYC_TUTOR_SECRET in $ENV_FILE."
  fi
fi
if [ "$dry_run" = false ]; then load_env; fi
web_will_install=false
case "$mode" in all|web) web_will_install=true ;; esac
install_agent() {
  local label template target node_path launch_path tailscale_path
  label="$1"
  template="$2"
  target="$AGENT_DIR/$label.plist"
  node_path="$(command -v node || true)"
  [ -n "$node_path" ] || die 'node is required to install AYC LaunchAgents.'
  launch_path="/usr/bin:/bin:/usr/sbin:/sbin:$(dirname "$node_path")"
  tailscale_path="$(command -v tailscale || true)"
  if [ -n "$tailscale_path" ]; then launch_path="$launch_path:$(dirname "$tailscale_path")"; fi
  if [ "$dry_run" = true ]; then
    log "DRY RUN: write $target from launchd/$template (mode 600)"
    log "DRY RUN: LaunchAgent PATH=$launch_path"
    log "DRY RUN: launchctl bootout $DOMAIN/$label"
    log "DRY RUN: launchctl bootstrap $DOMAIN $target"
    if [ "$label" != ai.ayc.backup ] && [ "$label" != ai.ayc.footprint ]; then log "DRY RUN: launchctl kickstart -k $DOMAIN/$label"; fi
    return
  fi
  render_plist "$ROOT/launchd/$template" "$target" "$ROOT" "$DATA_DIR" "$launch_path"
  launchctl bootout "$DOMAIN/$label" >/dev/null 2>&1 || true
  launchctl bootstrap "$DOMAIN" "$target"
  if [ "$label" != ai.ayc.backup ] && [ "$label" != ai.ayc.footprint ]; then launchctl kickstart -k "$DOMAIN/$label"; fi
  log "Installed $label"
}
case "$mode" in
  all|web) install_agent ai.ayc.web ai.ayc.web.plist.tmpl ;;
esac
if [ "$secret_generated" = true ] && [ "$web_will_install" = false ]; then
  web_service="$DOMAIN/ai.ayc.web"
  if [ "$dry_run" = true ]; then
    log "DRY RUN: if $web_service is loaded, launchctl kickstart -k $web_service because the tutor secret changed"
  elif launchctl print "$web_service" >/dev/null 2>&1; then
    launchctl kickstart -k "$web_service"
    log 'Restarted ai.ayc.web after generating the tutor secret.'
  fi
fi
case "$mode" in
  all|tutor) install_agent ai.ayc.tutor ai.ayc.tutor.plist.tmpl ;;
esac
case "$mode" in
  all|docsync) install_agent ai.ayc.docsync ai.ayc.docsync.plist.tmpl ;;
esac
case "$mode" in
  all|backup) install_agent ai.ayc.backup ai.ayc.backup.plist.tmpl ;;
esac
case "$mode" in
  all|footprint) install_agent ai.ayc.footprint ai.ayc.footprint.plist.tmpl ;;
esac
