#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# shellcheck source=scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"
clear_git_env
ROOT="${AYC_MAIN_DIR:-$(cd -P "$SCRIPT_DIR/.." >/dev/null 2>&1 && pwd -P)}"
[ -d "$ROOT" ] || die "main checkout is not a directory: $ROOT"
ROOT="$(canonical_dir "$ROOT")" || die "could not resolve main checkout: $ROOT"

DEPLOY_DIRS=()
DEPLOY_IDS=()
PROTECTED_DEPLOYS="$(protected_deploy_roots)" || die 'could not list protected deploy directories'
while IFS= read -r deploy_path; do
  [ -n "$deploy_path" ] || continue
  deploy_id="$(file_identity "$deploy_path")" || die "could not identify protected deploy directory: $deploy_path"
  duplicate=0
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for existing_id in "${DEPLOY_IDS[@]}"; do [ "$existing_id" != "$deploy_id" ] || duplicate=1; done
  fi
  if [ "$duplicate" -eq 0 ]; then
    DEPLOY_DIRS[${#DEPLOY_DIRS[@]}]="$deploy_path"
    DEPLOY_IDS[${#DEPLOY_IDS[@]}]="$deploy_id"
  fi
done <<EOF
$PROTECTED_DEPLOYS
EOF
if [ "${AYC_DEPLOY_DIR+x}" = x ]; then
  [ -d "$AYC_DEPLOY_DIR" ] || die "AYC_DEPLOY_DIR does not exist: $AYC_DEPLOY_DIR"
  explicit_deploy="$(canonical_dir "$AYC_DEPLOY_DIR")" || die "could not resolve AYC_DEPLOY_DIR: $AYC_DEPLOY_DIR"
  explicit_id="$(file_identity "$explicit_deploy")" || die "could not identify AYC_DEPLOY_DIR: $AYC_DEPLOY_DIR"
  duplicate=0
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for existing_id in "${DEPLOY_IDS[@]}"; do [ "$existing_id" != "$explicit_id" ] || duplicate=1; done
  fi
  if [ "$duplicate" -eq 0 ]; then DEPLOY_DIRS[${#DEPLOY_DIRS[@]}]="$explicit_deploy"; DEPLOY_IDS[${#DEPLOY_IDS[@]}]="$explicit_id"; fi
fi
assert_outside_deploy() {
  local candidate="$1" identity
  [ "${#DEPLOY_IDS[@]}" -gt 0 ] || return 0
  for identity in "${DEPLOY_IDS[@]}"; do
    if path_is_inside_identity "$candidate" "$identity"; then
      die "$2 is inside a protected deploy directory: $candidate"
    fi
  done
  return 0
}
assert_outside_deploy "$ROOT" 'wt-prune checkout'

COMMON_DIR="$(git -C "$ROOT" rev-parse --git-common-dir 2>/dev/null)" || die 'could not resolve git common directory'
case "$COMMON_DIR" in /*) ;; *) COMMON_DIR="$ROOT/$COMMON_DIR" ;; esac
COMMON_DIR="$(canonical_dir "$COMMON_DIR")" || die 'could not resolve git common directory'
refuse_replace_refs "$ROOT" "$COMMON_DIR"

usage() {
  cat <<'USAGE'
Usage: bash scripts/wt-prune.sh [--dry-run] [--base <ref>] [--under <dir>] [--branch-prefix <prefix>] [--keep-branch <branch>]... [-h|--help]

Safely remove clean worker worktrees only when HEAD is an ancestor of the
base commit. Keeps protected branches, worktrees without a commit at HEAD,
and any worktree containing a nested repository. Refuses replace refs and
grafts.
Set AYC_MAIN_DIR to select the checkout whose worktrees are managed.
USAGE
}

DRY_RUN=0
BASE=refs/heads/main
BASE_EXPLICIT=0
UNDER_INPUT=''
BRANCH_PREFIX=''
KEEP_BRANCHES=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --base)
      [ "$#" -ge 2 ] || { usage >&2; die '--base requires a ref'; }
      BASE="$2"
      BASE_EXPLICIT=1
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

if BASE_OID="$(resolve_base_commit "$ROOT" "$BASE" "$BASE_EXPLICIT")"; then
  :
else
  BASE_STATUS=$?
  [ "$BASE_STATUS" -ne 2 ] || die "ambiguous base: $BASE"
  die "base is not a commit: $BASE"
fi
BASE_SYMBOLIC_REF="${AYC_PRUNE_BASE_REF:-$BASE}"
BASE_SYMBOLIC_NAME="$(git -C "$ROOT" rev-parse --symbolic-full-name --quiet "$BASE_SYMBOLIC_REF" 2>/dev/null || true)"
BASE_BRANCH=''
case "$BASE_SYMBOLIC_NAME" in refs/heads/*) BASE_BRANCH="${BASE_SYMBOLIC_NAME#refs/heads/}" ;; esac
git -C "$ROOT" worktree list --porcelain > "$TMP_ROOT/worktrees" || die 'could not list git worktrees'

CURRENT_DIR="$(canonical_dir "$PWD")" || die 'could not resolve current directory'
ENTRY_PATH=''
ENTRY_BRANCH=''
ENTRY_LOCKED=0
WORKTREE_PATHS=()
WORKTREE_BRANCHES=()
WORKTREE_LOCKED=()
finish_entry() {
  [ -n "$ENTRY_PATH" ] || return 0
  WORKTREE_PATHS[${#WORKTREE_PATHS[@]}]="$ENTRY_PATH"
  WORKTREE_BRANCHES[${#WORKTREE_BRANCHES[@]}]="$ENTRY_BRANCH"
  WORKTREE_LOCKED[${#WORKTREE_LOCKED[@]}]="$ENTRY_LOCKED"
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

PROTECTED_BRANCHES=(main master)
[ -z "$BASE_BRANCH" ] || PROTECTED_BRANCHES[${#PROTECTED_BRANCHES[@]}]="$BASE_BRANCH"
for branch in "${WORKTREE_BRANCHES[@]}"; do
  [ -z "$branch" ] || PROTECTED_BRANCHES[${#PROTECTED_BRANCHES[@]}]="$branch"
done

branch_protected_for_entry() {
  local candidate="$1" current_index="$2" protected other_index registered=0
  [ -n "$candidate" ] || return 1
  for protected in "${PROTECTED_BRANCHES[@]}"; do
    if [ "$candidate" = "$protected" ]; then registered=1; break; fi
  done
  [ "$registered" -eq 1 ] || return 1
  for protected in main master "$BASE_BRANCH"; do [ -n "$protected" ] && [ "$candidate" = "$protected" ] && return 0; done
  for other_index in "${!WORKTREE_BRANCHES[@]}"; do
    [ "$other_index" -eq "$current_index" ] && continue
    [ "${WORKTREE_BRANCHES[$other_index]}" = "$candidate" ] && return 0
  done
  return 1
}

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

remove_scoped_stale_record() {
  local missing="$1" admin_root="$COMMON_DIR/worktrees" admin admin_id admin_root_id gitdir
  [ ! -e "$missing" ] && [ ! -L "$missing" ] || die "stale worktree directory reappeared: $missing"
  [ -d "$admin_root" ] || die "git worktree admin directory is missing: $admin_root"
  admin_root="$(canonical_dir "$admin_root")" || die "could not resolve git worktree admin directory: $admin_root"
  admin_root_id="$(file_identity "$admin_root")" || die "could not identify git worktree admin directory: $admin_root"
  for admin in "$admin_root"/*; do
    [ -d "$admin" ] && [ ! -L "$admin" ] || continue
    [ -f "$admin/gitdir" ] || continue
    gitdir="$(/usr/bin/python3 - "$admin" "$admin/gitdir" <<'PY'
import os, sys
admin, marker = sys.argv[1:]
with open(marker, encoding="utf-8") as stream:
    gitdir = stream.read().strip()
if not os.path.isabs(gitdir):
    gitdir = os.path.join(admin, gitdir)
print(os.path.normpath(gitdir))
PY
)" || continue
    expected_gitdir="$(/usr/bin/python3 - "$missing/.git" <<'PY'
import os, sys
print(os.path.normpath(sys.argv[1]))
PY
)" || continue
    [ "$gitdir" = "$expected_gitdir" ] || continue
    case "$admin/" in "$admin_root/"*) ;; *) die "refusing to remove worktree admin path outside $admin_root: $admin" ;; esac
    path_is_inside_identity "$admin" "$admin_root_id" || die "refusing to remove worktree admin path outside $admin_root: $admin"
    admin_id="$(file_identity "$admin")" || die "could not identify worktree admin directory: $admin"
    [ ! -e "$missing" ] && [ ! -L "$missing" ] || die "stale worktree directory reappeared: $missing"
    [ ! -L "$admin" ] && [ "$(file_identity "$admin")" = "$admin_id" ] || die "worktree admin directory changed: $admin"
    rm -rf "$admin"
    return 0
  done
  die "could not find worktree admin record for missing directory: $missing"
}

inspect_ignored_paths() {
  local worktree="$1" report
  git -C "$worktree" status --porcelain --untracked-files=all --ignored -z > "$TMP_ROOT/ignored-status" || die "could not inspect ignored paths: $worktree"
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
    disk_path = os.path.join(root, path.rstrip(b"/"))
    if not path.endswith(b"/") or not os.path.isdir(disk_path):
        if is_build(path): build_count += 1
        else: unsafe.append(path)
        return
    found = False
    for parent, dirs, files in os.walk(disk_path):
        dirs.sort(); files.sort()
        for name in files:
            relative = os.path.relpath(os.path.join(parent, name), root)
            if is_build(relative): build_count += 1
            else: unsafe.append(relative)
            found = True
        for name in dirs:
            relative = os.path.relpath(os.path.join(parent, name), root)
            if is_build(relative): build_count += 1
            found = True
    if not found:
        if is_build(path): build_count += 1
        else: unsafe.append(path)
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

has_submodules() {
  local worktree="$1" git_dir
  git -C "$worktree" ls-files -s > "$TMP_ROOT/index-stages" || die "could not inspect submodules: $worktree"
  if grep -q '^160000 ' "$TMP_ROOT/index-stages"; then return 0; fi
  git_dir="$(git -C "$worktree" rev-parse --absolute-git-dir)" || die "could not resolve worktree git directory: $worktree"
  [ -e "$git_dir/modules" ]
}

is_merged() {
  git -C "$ROOT" merge-base --is-ancestor "$1" "$BASE_OID"
}

inspect_nested_repository() {
  local worktree="$1" nested_path nested_parent
  NESTED_REPOSITORY=''
  nested_path="$(find "$worktree" -mindepth 2 -iname .git -prune -print -quit)" || die "could not inspect nested repositories: $worktree"
  [ -n "$nested_path" ] || return 1
  nested_parent="$(dirname "$nested_path")"
  NESTED_REPOSITORY="${nested_parent#"$worktree"/}"
  return 0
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
    if [ -n "$BRANCH_PREFIX" ] && [[ "$branch" != "$BRANCH_PREFIX"* ]]; then continue; fi
    IN_SCOPE=1
    if [ -n "$UNDER_DIR" ] && ! path_under_scope "$path"; then IN_SCOPE=0; fi
    [ "$IN_SCOPE" -eq 1 ] || continue
    if [ "${WORKTREE_LOCKED[$i]}" -eq 1 ]; then
      printf '%skeep %s: locked, directory missing\n' "$prefix" "$path"
      KEPT=$((KEPT + 1))
      continue
    fi
    if [ "$DRY_RUN" -eq 0 ] && { [ -n "$UNDER_DIR" ] || [ -n "$BRANCH_PREFIX" ]; }; then
      remove_scoped_stale_record "$path"
    fi
    printf '%sprune %s: directory missing\n' "$prefix" "$path"
    STALE=$((STALE + 1))
    continue
  fi
  physical_path="$(canonical_dir "$path")" || die "could not resolve worktree path: $path"
  if [ -n "$UNDER_DIR" ]; then
    path_under_scope "$physical_path" || continue
  fi
  if [ -n "$BRANCH_PREFIX" ]; then
    case "$branch" in "$BRANCH_PREFIX"*) ;; *) continue ;; esac
  fi
  IN_DEPLOY=0
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for deploy_id in "${DEPLOY_IDS[@]}"; do
      if path_is_inside_identity "$path" "$deploy_id"; then IN_DEPLOY=1; break; fi
    done
  fi
  if [ "$IN_DEPLOY" -eq 1 ]; then
    printf '%skeep %s: inside deploy directory\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if ! WORKTREE_HEAD="$(git -C "$path" rev-parse --verify --quiet 'HEAD^{commit}' 2>/dev/null)"; then
    printf '%skeep %s: no commit at HEAD\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if inspect_nested_repository "$path"; then
    printf '%skeep %s: nested repository: %s\n' "$prefix" "$path" "$NESTED_REPOSITORY"
    KEPT=$((KEPT + 1))
    continue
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
  if branch_protected_for_entry "$branch" "$i"; then
    printf '%skeep %s: protected branch %s\n' "$prefix" "$path" "$branch"
    KEPT=$((KEPT + 1))
    continue
  fi
  if [ "$physical_path" = "$ROOT" ]; then
    continue
  fi
  if [ "$(git -C "$path" config --bool core.sparseCheckout 2>/dev/null || true)" = true ]; then
    printf '%skeep %s: sparse checkout\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if has_submodules "$path"; then
    printf '%skeep %s: submodules\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  INDEX_FLAGS="$(git -C "$path" ls-files -v)" || die "could not inspect index flags: $path"
  if printf '%s\n' "$INDEX_FLAGS" | grep -Eq '^(S|[a-z])'; then
    printf '%skeep %s: skip-worktree or assume-unchanged files\n' "$prefix" "$path"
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
  inspect_ignored_paths "$path"
  OTHER_IGNORED_COUNT="$IGNORED_BUILD_COUNT"
  cp "$TMP_ROOT/ignored-status" "$TMP_ROOT/initial-ignored-status"
  cp "$TMP_ROOT/env-paths" "$TMP_ROOT/initial-env-paths"
  if [ -n "$IGNORED_FIRST_UNSAFE" ]; then
    case "$IGNORED_FIRST_UNSAFE" in
      'nested repository: '*) printf '%skeep %s: %s\n' "$prefix" "$path" "$IGNORED_FIRST_UNSAFE" ;;
      *) printf '%skeep %s: ignored files: %s\n' "$prefix" "$path" "$IGNORED_FIRST_UNSAFE" ;;
    esac
    KEPT=$((KEPT + 1))
    continue
  fi
  STATUS_OUTPUT="$(git -C "$path" status --porcelain --untracked-files=all)" || die "could not inspect worktree status: $path"
  if [ -n "$STATUS_OUTPUT" ]; then
    git -C "$path" status --porcelain --untracked-files=all -z > "$TMP_ROOT/status" || die "could not inspect worktree status: $path"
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
  RECORDED_HEAD="$WORKTREE_HEAD"
  if is_merged "$RECORDED_HEAD"; then
    :
  else
    printf '%skeep %s: commits not in base\n' "$prefix" "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    if [ -n "$branch" ]; then printf '%sremove %s (branch %s, %s ignored paths)\n' "$prefix" "$path" "$branch" "$OTHER_IGNORED_COUNT"; else printf '%sremove %s (detached, %s ignored paths)\n' "$prefix" "$path" "$OTHER_IGNORED_COUNT"; fi
    REMOVED=$((REMOVED + 1))
    continue
  fi

  inspect_ignored_paths "$path"
  FINAL_IGNORED_COUNT="$IGNORED_BUILD_COUNT"
  if [ -n "$IGNORED_FIRST_UNSAFE" ]; then
    printf 'keep %s: changed during run\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if inspect_nested_repository "$path"; then
    printf 'keep %s: nested repository: %s\n' "$path" "$NESTED_REPOSITORY"
    KEPT=$((KEPT + 1))
    continue
  fi
  if [ "$FINAL_IGNORED_COUNT" -ne "$OTHER_IGNORED_COUNT" ] ||
    ! cmp -s "$TMP_ROOT/initial-ignored-status" "$TMP_ROOT/ignored-status" ||
    ! cmp -s "$TMP_ROOT/initial-env-paths" "$TMP_ROOT/env-paths"; then
    printf 'keep %s: changed during run\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if cwd_in_use "$path"; then
    printf 'keep %s: changed during run\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if ! CURRENT_HEAD="$(git -C "$path" rev-parse --verify --quiet 'HEAD^{commit}' 2>/dev/null)"; then
    printf 'keep %s: no commit at HEAD\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  CURRENT_STATUS="$(git -C "$path" status --porcelain --untracked-files=all)" || die "could not recheck worktree status: $path"
  if [ "$CURRENT_HEAD" != "$RECORDED_HEAD" ] || [ -n "$CURRENT_STATUS" ]; then
    printf 'keep %s: changed during run\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if is_merged "$CURRENT_HEAD"; then
    :
  else
    printf 'keep %s: commits not in base\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  if has_submodules "$path"; then
    printf 'keep %s: submodules\n' "$path"
    KEPT=$((KEPT + 1))
    continue
  fi
  git -C "$ROOT" worktree remove "$path" || die "could not remove worktree: $path"
  if [ -n "$branch" ] && [ "$branch" != "$BASE" ]; then
    BRANCH_IN_USE=0
    for j in "${!WORKTREE_BRANCHES[@]}"; do
      if [ "$j" -ne "$i" ] && [ "${WORKTREE_BRANCHES[$j]}" = "$branch" ]; then BRANCH_IN_USE=1; fi
    done
    if [ "$BRANCH_IN_USE" -eq 0 ] && ! git -C "$ROOT" update-ref -d "refs/heads/$branch" "$RECORDED_HEAD"; then
      printf 'remove %s (branch %s kept: moved)\n' "$path" "$branch"
      REMOVED=$((REMOVED + 1))
      continue
    fi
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
