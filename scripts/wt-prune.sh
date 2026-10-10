#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# shellcheck source=scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"
ROOT="${AYC_MAIN_DIR:-$(cd -P "$SCRIPT_DIR/.." >/dev/null 2>&1 && pwd -P)}"
[ -d "$ROOT" ] || die "main checkout is not a directory: $ROOT"
ROOT="$(canonical_dir "$ROOT")" || die "could not resolve main checkout: $ROOT"

usage() {
  cat <<'USAGE'
Usage: bash scripts/wt-prune.sh [--dry-run] [--base <ref>] [--under <dir>] [--branch-prefix <prefix>] [--keep-branch <branch>]... [-h|--help]

Safely remove clean worker worktrees whose commits are present in the base ref.
Set AYC_MAIN_DIR to select the checkout whose worktrees are managed.
USAGE
}

DRY_RUN=0
BASE=main
UNDER_INPUT=''
BRANCH_PREFIX=''
KEEP_BRANCHES=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --base)
      [ "$#" -ge 2 ] || { usage >&2; die '--base requires a ref'; }
      BASE="$2"
      shift 2
      ;;
    --under)
      [ "$#" -ge 2 ] || { usage >&2; die '--under requires a directory'; }
      UNDER_INPUT="$2"
      shift 2
      ;;
    --branch-prefix)
      [ "$#" -ge 2 ] || { usage >&2; die '--branch-prefix requires a prefix'; }
      BRANCH_PREFIX="$2"
      shift 2
      ;;
    --keep-branch)
      [ "$#" -ge 2 ] || { usage >&2; die '--keep-branch requires a branch'; }
      KEEP_BRANCHES[${#KEEP_BRANCHES[@]}]="$2"
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

UNDER_DIR=''
if [ -n "$UNDER_INPUT" ]; then
  if [ -d "$UNDER_INPUT" ]; then
    UNDER_DIR="$(canonical_dir "$UNDER_INPUT")" || die "could not resolve --under directory: $UNDER_INPUT"
  else
    SCOPE_PATH="$UNDER_INPUT"
    SCOPE_SUFFIX=''
    while [ ! -d "$SCOPE_PATH" ]; do
      [ "$SCOPE_PATH" != / ] || die "could not resolve --under directory: $UNDER_INPUT"
      SCOPE_SUFFIX="/$(basename "$SCOPE_PATH")$SCOPE_SUFFIX"
      SCOPE_PARENT="$(dirname "$SCOPE_PATH")"
      [ "$SCOPE_PARENT" != "$SCOPE_PATH" ] || die "could not resolve --under directory: $UNDER_INPUT"
      SCOPE_PATH="$SCOPE_PARENT"
    done
    UNDER_DIR="$(canonical_dir "$SCOPE_PATH")$SCOPE_SUFFIX"
  fi
fi

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ayc-wt-prune.XXXXXX")" || die 'could not create temporary directory'
cleanup() { rm -rf "$TMP_ROOT"; }
trap cleanup EXIT

git -C "$ROOT" rev-parse --verify "$BASE^{commit}" >/dev/null || die "base ref does not resolve to a commit: $BASE"
git -C "$ROOT" worktree list --porcelain > "$TMP_ROOT/worktrees" || die 'could not list git worktrees'

CURRENT_DIR="$(canonical_dir "$PWD")" || die 'could not resolve current directory'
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
    if [ -z "$UNDER_DIR" ] && { [ -z "$BRANCH_PREFIX" ] || [[ "$branch" == "$BRANCH_PREFIX"* ]]; }; then
      printf '%sprune %s: directory missing\n' "$prefix" "$path"
      STALE=$((STALE + 1))
    fi
    continue
  fi
  physical_path="$(canonical_dir "$path")" || die "could not resolve worktree path: $path"
  if [ -n "$UNDER_DIR" ]; then
    case "$physical_path/" in "$UNDER_DIR/"*) ;; *) continue ;; esac
  fi
  if [ -n "$BRANCH_PREFIX" ]; then
    case "$branch" in "$BRANCH_PREFIX"*) ;; *) continue ;; esac
  fi
  KEEP_BRANCH=0
  if [ "${#KEEP_BRANCHES[@]}" -gt 0 ]; then
    for keep_branch in "${KEEP_BRANCHES[@]}"; do
      if [ "$branch" = "$keep_branch" ]; then KEEP_BRANCH=1; break; fi
    done
  fi
  if [ "$KEEP_BRANCH" -eq 1 ]; then
    printf '%skeep %s: retained by caller\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if [ "$physical_path" = "$ROOT" ]; then
    continue
  fi
  IGNORE_COUNTS="$(git -C "$path" status --porcelain --ignored -z | /usr/bin/python3 -c 'import os,sys; records=sys.stdin.buffer.read().split(b"\0"); secrets=other=0
for record in records:
    if not record.startswith(b"!! "): continue
    base=os.path.basename(record[3:].rstrip(b"/"))
    if base.startswith(b".env") and base != b".env.example": secrets += 1
    else: other += 1
print(f"{secrets}\t{other}")')" || die "could not inspect ignored paths: $path"
  SECRET_COUNT="${IGNORE_COUNTS%%$'\t'*}"
  OTHER_IGNORED_COUNT="${IGNORE_COUNTS#*$'\t'}"
  if [ "$SECRET_COUNT" -gt 0 ]; then
    printf '%skeep %s: ignored secrets\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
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
  if cwd_in_use "$physical_path"; then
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
    if [ -n "$branch" ]; then printf '%sremove %s (branch %s, %s ignored paths)\n' "$prefix" "$path" "$branch" "$OTHER_IGNORED_COUNT"; else printf '%sremove %s (detached, %s ignored paths)\n' "$prefix" "$path" "$OTHER_IGNORED_COUNT"; fi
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
  if [ -n "$branch" ]; then printf '%sremove %s (branch %s, %s ignored paths)\n' "$prefix" "$path" "$branch" "$OTHER_IGNORED_COUNT"; else printf '%sremove %s (detached, %s ignored paths)\n' "$prefix" "$path" "$OTHER_IGNORED_COUNT"; fi
  REMOVED=$((REMOVED + 1))
done

if [ "$DRY_RUN" -eq 1 ]; then
  if [ -z "$UNDER_DIR" ] && [ -z "$BRANCH_PREFIX" ]; then
    git -C "$ROOT" worktree prune --dry-run >/dev/null || die 'could not preview worktree prune'
  fi
  printf 'Summary: would remove %s, kept %s, stale %s\n' "$REMOVED" "$KEPT" "$STALE"
else
  if [ -z "$UNDER_DIR" ] && [ -z "$BRANCH_PREFIX" ]; then
    git -C "$ROOT" worktree prune >/dev/null || die 'could not prune stale worktree records'
  fi
  printf 'Summary: removed %s, kept %s, stale %s\n' "$REMOVED" "$KEPT" "$STALE"
fi
