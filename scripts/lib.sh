#!/bin/bash

log() { printf '[ayc] %s\n' "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

find_tailscale() {
  if command -v tailscale >/dev/null 2>&1; then
    command -v tailscale
  elif [ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]; then
    printf '%s\n' /Applications/Tailscale.app/Contents/MacOS/Tailscale
  else
    return 1
  fi
}

load_env() {
  AYC_ENV_FILE="${AYC_ENV_FILE:-$HOME/.config/ayc/ayc.env}"
  if [ -f "$AYC_ENV_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$AYC_ENV_FILE"
    set +a
  fi
}

escape_sed_replacement() {
  printf '%s' "$1" | sed 's/[\\&|]/\\&/g'
}

render_plist() {
  local template="$1"
  local output="$2"
  local repository_root="$3"
  local data_dir="$4"
  local launch_path="$5"
  local escaped_root
  local escaped_data
  local escaped_path
  escaped_root="$(escape_sed_replacement "$repository_root")"
  escaped_data="$(escape_sed_replacement "$data_dir")"
  escaped_path="$(escape_sed_replacement "$launch_path")"
  sed -e "s|{{REPO_ROOT}}|$escaped_root|g" \
    -e "s|{{PATH}}|$escaped_path|g" \
    -e "s|{{DATA_DIR}}|$escaped_data|g" "$template" > "$output"
  chmod 600 "$output"
}

repo_root() {
  local source_path
  source_path="${BASH_SOURCE[0]}"
  while [ -L "$source_path" ]; do
    local source_dir
    source_dir="$(cd -P "$(dirname "$source_path")" >/dev/null 2>&1 && pwd)"
    source_path="$(readlink "$source_path")"
    case "$source_path" in /*) ;; *) source_path="$source_dir/$source_path" ;; esac
  done
  cd -P "$(dirname "$source_path")/.." >/dev/null 2>&1 && pwd
}
