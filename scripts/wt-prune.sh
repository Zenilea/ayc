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

path_under_scope() {
  local candidate="$1" resolved suffix='' parent
  if [ -d "$candidate" ]; then
    resolved="$(canonical_dir "$candidate")" || return 1
  else
    resolved="$candidate"
    while [ ! -d "$resolved" ]; do
      [ "$resolved" != / ] || return 1
      suffix="/$(basename "$resolved")$suffix"
      parent="$(dirname "$resolved")"
      [ "$parent" != "$resolved" ] || return 1
      resolved="$parent"
    done
    resolved="$(canonical_dir "$resolved")$suffix"
  fi
  case "$resolved/" in "$UNDER_DIR/"*) return 0 ;; esac
  return 1
}

inspect_ignored_paths() {
  local worktree="$1" report
  git -C "$worktree" status --porcelain --ignored -z > "$TMP_ROOT/ignored-status" || die "could not inspect ignored paths: $worktree"
  find "$worktree" \( -name node_modules -o -name .git \) -prune -o \
    -name '.env*' ! -name '.env.example' -print0 > "$TMP_ROOT/env-paths" || die "could not find environment files: $worktree"
  report="$(/usr/bin/python3 - "$TMP_ROOT/ignored-status" "$TMP_ROOT/env-paths" "$worktree" <<'PY'
import os, sys
build_names = {b"node_modules", b".next", b".turbo", b"dist", b"coverage",
               b"playwright-report", b"test-results"}
def is_build(path):
    parts = [part for part in path.rstrip(b"/").split(b"/") if part]
    if not parts: return False
    base = parts[-1]
    return parts[0] in build_names or base in build_names or base.endswith(b".tsbuildinfo") or base == b".DS_Store"
def display(path):
    return os.fsdecode(path).replace("\\", "\\\\").replace("\n", "\\n").replace("\t", "\\t")
with open(sys.argv[1], "rb") as stream: records = stream.read().split(b"\0")
root = os.fsencode(sys.argv[3])
ignored = [record[3:] for record in records if record.startswith(b"!! ")]
build_count = 0
unsafe = []
def inspect(path):
    global build_count
    if is_build(path):
        build_count += 1
        return
    disk_path = os.path.join(root, path.rstrip(b"/"))
    if not path.endswith(b"/") or not os.path.isdir(disk_path):
        unsafe.append(path)
        return
    found = False
    for parent, dirs, files in os.walk(disk_path):
        dirs.sort(); files.sort()
        for name in list(dirs):
            relative = os.path.relpath(os.path.join(parent, name), root)
            if is_build(relative):
                build_count += 1
                dirs.remove(name)
                found = True
        for name in files:
            relative = os.path.relpath(os.path.join(parent, name), root)
            if is_build(relative): build_count += 1
            else: unsafe.append(relative)
            found = True
    if not found: unsafe.append(path)
for path in ignored: inspect(path)
with open(sys.argv[2], "rb") as stream: env_paths = [path for path in stream.read().split(b"\0") if path]
if env_paths:
    for path in env_paths:
        if path.startswith(root + os.sep.encode()): path = path[len(root) + 1:]
        unsafe.append(path)
first = display(unsafe[0]) if unsafe else ""
print(f"{build_count}\t{first}")
PY
)" || die "could not classify ignored paths: $worktree"
  IGNORED_BUILD_COUNT="${report%%$'\t'*}"
  IGNORED_FIRST_UNSAFE="${report#*$'\t'}"
}

REMOVED=0
KEPT=0
STALE=0
SCOPED_STALE=0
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
    if [ -n "$BRANCH_PREFIX" ] && [[ "$branch" != "$BRANCH_PREFIX"* ]]; then continue; fi
    if [ -z "$UNDER_DIR" ]; then
      printf '%sprune %s: directory missing\n' "$prefix" "$path"
      STALE=$((STALE + 1))
      SCOPED_STALE=1
    elif path_under_scope "$path"; then
      printf '%sprune %s: directory missing\n' "$prefix" "$path"
      STALE=$((STALE + 1))
      SCOPED_STALE=1
    fi
    continue
  fi
  physical_path="$(canonical_dir "$path")" || die "could not resolve worktree path: $path"
  if [ -n "$UNDER_DIR" ]; then
    path_under_scope "$physical_path" || continue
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
  inspect_ignored_paths "$path"
  OTHER_IGNORED_COUNT="$IGNORED_BUILD_COUNT"
  if [ -n "$IGNORED_FIRST_UNSAFE" ]; then
    printf '%skeep %s: ignored files: %s\n' "$prefix" "$path" "$IGNORED_FIRST_UNSAFE"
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
  if cwd_in_use "$path"; then
    printf '%skeep %s: in use\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  STATUS_OUTPUT="$(git -C "$path" status --porcelain)" || die "could not inspect worktree status: $path"
  if [ -n "$STATUS_OUTPUT" ]; then
    git -C "$path" status --porcelain -z > "$TMP_ROOT/status" || die "could not inspect worktree status: $path"
    FIRST_STATUS_PATH="$(/usr/bin/python3 - "$TMP_ROOT/status" <<'PY'
import os, sys
data = open(sys.argv[1], "rb").read().split(b"\0")
for record in data:
    if record:
        print(os.fsdecode(record[3:]).replace("\\", "\\\\").replace("\n", "\\n"))
        break
PY
)" || die "could not read worktree status: $path"
    printf '%skeep %s: uncommitted changes: %s\n' "$prefix" "$path" "$FIRST_STATUS_PATH"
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

  inspect_ignored_paths "$path"
  if [ -n "$IGNORED_FIRST_UNSAFE" ]; then
    printf 'keep %s: ignored files: %s\n' "$path" "$IGNORED_FIRST_UNSAFE"
    KEPT=$((KEPT + 1))
    continue
  fi
  if cwd_in_use "$path"; then
    printf 'keep %s: in use\n' "$path"
    KEPT=$((KEPT + 1))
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
  if { [ -z "$UNDER_DIR" ] && [ -z "$BRANCH_PREFIX" ]; } || [ "$SCOPED_STALE" -eq 1 ]; then
    git -C "$ROOT" worktree prune >/dev/null || die 'could not prune stale worktree records'
  fi
  printf 'Summary: removed %s, kept %s, stale %s\n' "$REMOVED" "$KEPT" "$STALE"
fi
