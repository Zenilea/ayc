#!/bin/bash

log() { printf '[ayc] %s\n' "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

clear_git_env() {
  local git_env_vars env_name
  export GIT_NO_REPLACE_OBJECTS=1
  git_env_vars="$(git rev-parse --local-env-vars 2>/dev/null)" || return 0
  [ -n "$git_env_vars" ] || return 0
  for env_name in $git_env_vars; do unset "$env_name"; done
}

resolve_base_commit() {
  [ "$#" -eq 3 ] || return 1
  local root="$1" base="$2" explicit="$3" symbolic branch_oid tag_oid
  if [ "$explicit" -eq 1 ]; then
    symbolic="$(git -C "$root" rev-parse --symbolic-full-name --quiet "$base" 2>/dev/null || true)"
    if [ -z "$symbolic" ]; then
      branch_oid="$(git -C "$root" rev-parse --verify --quiet "refs/heads/$base^{commit}" 2>/dev/null || true)"
      tag_oid="$(git -C "$root" rev-parse --verify --quiet "refs/tags/$base^{commit}" 2>/dev/null || true)"
      [ -z "$branch_oid" ] || [ -z "$tag_oid" ] || return 2
    fi
  fi
  git -C "$root" rev-parse --verify --quiet "$base^{commit}"
}

refuse_replace_refs() {
  [ "$#" -eq 2 ] || die 'internal replace-ref check requires ROOT and common directory'
  local root="$1" common="$2" refs
  [ ! -e "$common/info/grafts" ] || die "refusing replace refs or grafts: $common/info/grafts exists"
  if [ -d "$common/refs/replace" ] && find "$common/refs/replace" -mindepth 1 -print -quit | grep -q .; then
    die "refusing replace refs or grafts: $common/refs/replace is not empty"
  fi
  refs="$(git -C "$root" for-each-ref refs/replace)" || die 'could not inspect replace refs'
  [ -z "$refs" ] || die 'refusing replace refs or grafts: refs/replace has entries'
}

resolve_round_base() {
  [ "$#" -eq 2 ] || die 'internal base resolution requires a ref and explicit flag'
  if BASE_OID="$(resolve_base_commit "$ROOT" "$1" "$2")"; then
    return 0
  else
    local base_status=$?
    [ "$base_status" -ne 2 ] || die "ambiguous base: $1"
    die "base is not a commit: $1"
  fi
}

canonical_dir() {
  [ "$#" -eq 1 ] && [ -d "$1" ] || return 1
  (cd -P "$1" >/dev/null 2>&1 && /bin/pwd -P)
}

file_identity() {
  [ "$#" -eq 1 ] || return 1
  stat -f '%d:%i' "$1"
}

path_is_inside_identity() {
  [ "$#" -eq 2 ] || return 1
  local probe="$1" target_id="$2" probe_id parent
  if [ -d "$probe" ]; then
    probe="$(canonical_dir "$probe")" || return 1
  elif [ -e "$probe" ] || [ -L "$probe" ]; then
    parent="$(canonical_dir "$(dirname "$probe")")" || return 1
    probe="$parent/$(basename "$probe")"
  fi
  while :; do
    if [ -e "$probe" ] || [ -L "$probe" ]; then
      if probe_id="$(file_identity "$probe" 2>/dev/null)"; then
        [ "$probe_id" = "$target_id" ] && return 0
      fi
    fi
    [ "$probe" != / ] || break
    parent="$(dirname "$probe")"
    [ "$parent" != "$probe" ] || break
    probe="$parent"
  done
  return 1
}

protected_deploy_roots() {
  local candidate owner_home username canonical seen
  local -a candidates=()
  candidates[${#candidates[@]}]="${HOME:-}/Projects/ayc-deploy"
  owner_home="$(/usr/bin/python3 -c 'import os,pwd;print(pwd.getpwuid(os.getuid()).pw_dir)' 2>/dev/null || true)"
  if [ -z "$owner_home" ]; then
    username="$(id -un 2>/dev/null || true)"
    if [ -n "$username" ]; then
      owner_home="$(dscl . -read "/Users/$username" NFSHomeDirectory 2>/dev/null | sed -n 's/^NFSHomeDirectory: //p' | head -n 1 || true)"
    fi
  fi
  [ -z "$owner_home" ] || candidates[${#candidates[@]}]="$owner_home/Projects/ayc-deploy"
  [ -z "${AYC_OWNER_HOME:-}" ] || candidates[${#candidates[@]}]="$AYC_OWNER_HOME/Projects/ayc-deploy"
  seen=' '
  for candidate in "${candidates[@]}"; do
    [ -d "$candidate" ] || continue
    canonical="$(canonical_dir "$candidate")" || continue
    case "$seen" in *" $canonical "*) continue ;; esac
    printf '%s\n' "$canonical"
    seen="$seen$canonical "
  done
}

cwd_in_use() {
  [ "$#" -ge 1 ] && [ "$#" -le 2 ] || return 0
  local target="$1" lsof_output cwd_path cwd_real target_lower names lower_names
  local i cwd_lower
  local -a cwd_paths=() lower_paths=()
  if [ "$#" -eq 2 ]; then
    lsof_output="$2"
  else
    if ! command -v lsof >/dev/null 2>&1; then
      log 'WARNING: lsof is unavailable; treating every candidate as in use' >&2
      return 0
    fi
    if ! lsof_output="$(lsof -d cwd -Fn 2>/dev/null)"; then
      log 'WARNING: lsof failed; treating every candidate as in use' >&2
      return 0
    fi
  fi
  target="$(canonical_dir "$target" 2>/dev/null)" || return 0
  names="$(printf '%s\n' "$lsof_output" | sed -n 's/^n//p' | sed 's#^[^/]#/#')"
  lower_names="$(printf '%s\n' "$names" | tr '[:upper:]' '[:lower:]')"
  target_lower="$(printf '%s' "$target" | tr '[:upper:]' '[:lower:]')"
  while IFS= read -r cwd_path; do cwd_paths[${#cwd_paths[@]}]="$cwd_path"; done <<EOF
$names
EOF
  while IFS= read -r cwd_path; do lower_paths[${#lower_paths[@]}]="$cwd_path"; done <<EOF
$lower_names
EOF
  for i in "${!cwd_paths[@]}"; do
    cwd_path="${cwd_paths[$i]}"
    case "$cwd_path" in /*) ;; *) cwd_path="/$cwd_path" ;; esac
    cwd_lower="${lower_paths[$i]}"
    case "$cwd_lower/" in "$target_lower/"*) ;; *) continue ;; esac
    if [ -d "$cwd_path" ]; then
      cwd_real="$(canonical_dir "$cwd_path")" || return 0
    else
      cwd_real="$cwd_path"
    fi
    case "$cwd_real/" in "$target/"*) return 0 ;; esac
  done
  return 1
}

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
