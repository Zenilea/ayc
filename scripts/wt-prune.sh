#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# shellcheck source=scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"
ROOT="${AYC_MAIN_DIR:-$(cd -P "$SCRIPT_DIR/.." >/dev/null 2>&1 && pwd -P)}"
[ -d "$ROOT" ] || die "main checkout is not a directory: $ROOT"
ROOT="$(cd -P "$ROOT" >/dev/null 2>&1 && pwd -P)" || die "could not resolve main checkout: $ROOT"

usage() {
  cat <<'USAGE'
Usage: bash scripts/wt-prune.sh [--dry-run] [--base <ref>] [-h|--help]

Safely remove clean worker worktrees whose commits are present in the base ref.
Set AYC_MAIN_DIR to select the checkout whose worktrees are managed.
USAGE
}

DRY_RUN=0
BASE=main
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --base)
      [ "$#" -ge 2 ] || { usage >&2; die '--base requires a ref'; }
      BASE="$2"
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ayc-wt-prune.XXXXXX")" || die 'could not create temporary directory'
cleanup() { rm -rf "$TMP_ROOT"; }
trap cleanup EXIT

git -C "$ROOT" rev-parse --verify "$BASE^{commit}" >/dev/null || die "base ref does not resolve to a commit: $BASE"
git -C "$ROOT" worktree list --porcelain > "$TMP_ROOT/worktrees" || die 'could not list git worktrees'

CURRENT_DIR="$(pwd -P)"
ENTRY_PATH=''
ENTRY_BRANCH=''
ENTRY_LOCKED=0
FIRST_ENTRY=1
WORKTREE_PATHS=()
WORKTREE_BRANCHES=()
WORKTREE_LOCKED=()
finish_entry() {
  [ -n "$ENTRY_PATH" ] || return 0
  if [ "$FIRST_ENTRY" -eq 1 ]; then
    FIRST_ENTRY=0
  else
    WORKTREE_PATHS[${#WORKTREE_PATHS[@]}]="$ENTRY_PATH"
    WORKTREE_BRANCHES[${#WORKTREE_BRANCHES[@]}]="$ENTRY_BRANCH"
    WORKTREE_LOCKED[${#WORKTREE_LOCKED[@]}]="$ENTRY_LOCKED"
  fi
  ENTRY_PATH=''
  ENTRY_BRANCH=''
  ENTRY_LOCKED=0
}
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    'worktree '*) finish_entry; ENTRY_PATH="${line#worktree }" ;;
    'branch '*) ENTRY_BRANCH="${line#branch refs/heads/}" ;;
    locked|locked\ *) ENTRY_LOCKED=1 ;;
    '') finish_entry ;;
  esac
done < "$TMP_ROOT/worktrees"
finish_entry

if command -v lsof >/dev/null 2>&1; then
  if LSOF_OUTPUT="$(lsof -d cwd -Fn 2>/dev/null)"; then
    LSOF_FAILED=0
  else
    LSOF_FAILED=1
    log 'WARNING: lsof failed; treating every worker worktree as in use'
  fi
else
  LSOF_FAILED=1
  log 'WARNING: lsof is unavailable; treating every worker worktree as in use'
fi

is_in_use() {
  local candidate="$1"
  local cwd_path
  [ "$LSOF_FAILED" -eq 0 ] || return 0
  while IFS= read -r cwd_path; do
    case "$cwd_path" in
      "$candidate"|"$candidate"/*) return 0 ;;
    esac
  done <<EOF
$(printf '%s\n' "$LSOF_OUTPUT" | sed -n 's/^n//p')
EOF
  return 1
}

REMOVED=0
KEPT=0
STALE=0
for i in "${!WORKTREE_PATHS[@]}"; do
  path="${WORKTREE_PATHS[$i]}"
  branch="${WORKTREE_BRANCHES[$i]}"
  prefix=''
  [ "$DRY_RUN" -eq 0 ] || prefix='[dry-run] '

  # Keep the checkout containing this script intact, even when invoked elsewhere.
  if [ "$path" = "$ROOT" ]; then
    continue
  fi
  if [ ! -d "$path" ]; then
    printf '%sprune %s: directory missing\n' "$prefix" "$path"
    STALE=$((STALE + 1))
    continue
  fi
  physical_path="$(cd "$path" >/dev/null 2>&1 && pwd -P)" || die "could not resolve worktree path: $path"
  if [ "$physical_path" = "$ROOT" ]; then
    continue
  fi
  case "$CURRENT_DIR/" in
    "$physical_path/"*)
      printf '%skeep %s: current directory\n' "$prefix" "$path"
      KEPT=$((KEPT + 1))
      continue
      ;;
  esac
  if [ "${WORKTREE_LOCKED[$i]}" -eq 1 ]; then
    printf '%skeep %s: locked\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if is_in_use "$physical_path"; then
    printf '%skeep %s: in use\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  STATUS_OUTPUT="$(git -C "$path" status --porcelain)" || die "could not inspect worktree status: $path"
  if [ -n "$STATUS_OUTPUT" ]; then
    printf '%skeep %s: uncommitted changes\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  CHERRY_OUTPUT="$(git -C "$path" cherry "$BASE" HEAD)" || die "could not compare $path with base $BASE"
  AHEAD="$(printf '%s\n' "$CHERRY_OUTPUT" | awk '/^\+/{count++} END {print count+0}')"
  if [ "$AHEAD" -gt 0 ]; then
    printf '%skeep %s: %s commits not in %s\n' "$prefix" "$path" "$AHEAD" "$BASE"
    KEPT=$((KEPT + 1))
    continue
  fi

  if [ "$DRY_RUN" -eq 1 ]; then
    if [ -n "$branch" ]; then printf '%sremove %s (branch %s)\n' "$prefix" "$path" "$branch"; else printf '%sremove %s (detached)\n' "$prefix" "$path"; fi
    REMOVED=$((REMOVED + 1))
    continue
  fi

  git -C "$ROOT" worktree remove "$path" || die "could not remove worktree: $path"
  if [ -n "$branch" ] && [ "$branch" != "$BASE" ]; then
    BRANCH_IN_USE=0
    for j in "${!WORKTREE_BRANCHES[@]}"; do
      if [ "$j" -ne "$i" ] && [ "${WORKTREE_BRANCHES[$j]}" = "$branch" ]; then BRANCH_IN_USE=1; fi
    done
    if [ "$BRANCH_IN_USE" -eq 0 ]; then git -C "$ROOT" branch -D "$branch" || die "could not delete branch: $branch"; fi
  fi
  if [ -n "$branch" ]; then printf '%sremove %s (branch %s)\n' "$prefix" "$path" "$branch"; else printf '%sremove %s (detached)\n' "$prefix" "$path"; fi
  REMOVED=$((REMOVED + 1))
done

if [ "$DRY_RUN" -eq 1 ]; then
  git -C "$ROOT" worktree prune --dry-run >/dev/null || die 'could not preview worktree prune'
  printf 'Summary: would remove %s, kept %s, stale %s\n' "$REMOVED" "$KEPT" "$STALE"
else
  git -C "$ROOT" worktree prune >/dev/null || die 'could not prune stale worktree records'
  printf 'Summary: removed %s, kept %s, stale %s\n' "$REMOVED" "$KEPT" "$STALE"
fi
