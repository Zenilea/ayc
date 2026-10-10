#!/bin/bash
set -euo pipefail

if [ "$(uname -s)" != Darwin ]; then
  printf 'SKIP wt-prune: needs macOS APFS (case-insensitive paths, BSD stat)\n'
  exit 0
fi

fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null 2>&1 && pwd -P)" || fail 'could not locate repository root'
TEST_ROOT="$(cd "$(mktemp -d)" >/dev/null 2>&1 && pwd -P)" || fail 'could not create test directory'
PROCESS_PID=''
cleanup() {
  if [ -n "$PROCESS_PID" ]; then kill "$PROCESS_PID" >/dev/null 2>&1 || true; wait "$PROCESS_PID" 2>/dev/null || true; fi
  chmod -R u+rwx "$TEST_ROOT" 2>/dev/null || true
  rm -rf "$TEST_ROOT"
}
trap cleanup EXIT
FIXTURE="$TEST_ROOT/repo"
mkdir -p "$FIXTURE/scripts"
cp "$ROOT/scripts/wt-prune.sh" "$FIXTURE/scripts/wt-prune.sh"
cp "$ROOT/scripts/lib.sh" "$FIXTURE/scripts/lib.sh"
chmod +x "$FIXTURE/scripts/wt-prune.sh"
git -C "$FIXTURE" init -b main >/dev/null
git -C "$FIXTURE" config user.name 'WT Prune Test'
git -C "$FIXTURE" config user.email 'wt-prune@example.test'
git -C "$FIXTURE" config status.showUntrackedFiles no
printf 'node_modules/\n.next/\n.env*\nimports/\ndist/\n*.log\nsecret.db\ndist.txt\n' > "$FIXTURE/.gitignore"
printf 'base\n' > "$FIXTURE/tracked.txt"
git -C "$FIXTURE" add .gitignore tracked.txt
git -C "$FIXTURE" commit -m 'initial main' >/dev/null
FIXTURE_BASE="$(git -C "$FIXTURE" rev-parse main)" || fail 'could not resolve fixture base commit'

(cd "$FIXTURE" && GIT_DIR="$FIXTURE/.git" GIT_WORK_TREE="$FIXTURE" /bin/bash -c '. scripts/lib.sh; clear_git_env; [ "$GIT_NO_REPLACE_OBJECTS" = 1 ]; git rev-parse --show-toplevel' > "$TEST_ROOT/clear-git-env.out") || fail 'clear_git_env did not clear inherited git state or set GIT_NO_REPLACE_OBJECTS'
grep -Fqx "$FIXTURE" "$TEST_ROOT/clear-git-env.out" || fail 'clear_git_env left the wrong repository context'
pass 'clear_git_env unsets local Git variables and exports GIT_NO_REPLACE_OBJECTS=1'

RELATIVE_SUPPORT=0
RELATIVE_PROBE="$TEST_ROOT/relative-probe-repo"
mkdir -p "$RELATIVE_PROBE"
git -C "$RELATIVE_PROBE" init -b main >/dev/null
git -C "$RELATIVE_PROBE" config user.name 'Relative Path Probe'
git -C "$RELATIVE_PROBE" config user.email 'relative-path@example.test'
printf 'probe\n' > "$RELATIVE_PROBE/probe.txt"
git -C "$RELATIVE_PROBE" add probe.txt
git -C "$RELATIVE_PROBE" commit -m probe >/dev/null
if git -C "$RELATIVE_PROBE" worktree add --relative-paths -b probe "$TEST_ROOT/relative-probe-wt" main >/dev/null 2>&1; then RELATIVE_SUPPORT=1; fi

WORKTREES="$TEST_ROOT/WT-UPPER"
mkdir -p "$WORKTREES"
add_branch_worktree() {
  git -C "$FIXTURE" worktree add -b "$1" "$2" main >/dev/null
}

MERGED="$WORKTREES/merged"
add_branch_worktree merged-branch "$MERGED"
printf 'merged\n' > "$MERGED/merged.txt"
git -C "$MERGED" add merged.txt
git -C "$MERGED" commit -m 'merged change' >/dev/null
git -C "$FIXTURE" merge --no-ff merged-branch -m 'merge worker branch' >/dev/null

CHERRY="$WORKTREES/cherry"
add_branch_worktree cherry-branch "$CHERRY"
printf 'cherry picked\n' > "$CHERRY/cherry.txt"
git -C "$CHERRY" add cherry.txt
git -C "$CHERRY" commit -m 'cherry picked change' >/dev/null
CHERRY_COMMIT="$(git -C "$CHERRY" rev-parse HEAD)" || fail 'could not resolve cherry-pick fixture commit'
printf 'advance base before cherry-pick\n' > "$FIXTURE/advance-before-cherry.txt"
git -C "$FIXTURE" add advance-before-cherry.txt
git -C "$FIXTURE" commit -m 'advance main before cherry-pick' >/dev/null
git -C "$FIXTURE" cherry-pick "$CHERRY_COMMIT" >/dev/null
[ "$(git -C "$FIXTURE" rev-parse HEAD)" != "$CHERRY_COMMIT" ] || fail 'cherry-pick did not create a distinct commit SHA'

AHEAD="$WORKTREES/ahead"
add_branch_worktree ahead-branch "$AHEAD"
printf 'ahead\n' > "$AHEAD/ahead.txt"
git -C "$AHEAD" add ahead.txt
git -C "$AHEAD" commit -m 'unmerged change' >/dev/null

TRACKED="$WORKTREES/tracked-modification"
add_branch_worktree tracked-branch "$TRACKED"
printf 'modified\n' > "$TRACKED/tracked.txt"

UNTRACKED="$WORKTREES/untracked"
add_branch_worktree untracked-branch "$UNTRACKED"
printf 'untracked\n' > "$UNTRACKED/untracked.txt"

IGNORED="$WORKTREES/ignored"
add_branch_worktree ignored-branch "$IGNORED"
mkdir -p "$IGNORED/node_modules" "$IGNORED/.next"
printf 'ignored\n' > "$IGNORED/node_modules/x"
printf 'build output\n' > "$IGNORED/.next/y"

DETACHED="$WORKTREES/detached"
git -C "$FIXTURE" worktree add --detach "$DETACHED" main >/dev/null

SPACED="$WORKTREES/worker with space"
add_branch_worktree spaced-branch "$SPACED"

LOCKED="$WORKTREES/locked"
add_branch_worktree locked-branch "$LOCKED"
git -C "$FIXTURE" worktree lock "$LOCKED"

STALE="$WORKTREES/stale"
add_branch_worktree stale-branch "$STALE"
rm -rf "$STALE"

IN_USE="$WORKTREES/in-use"
CASE_WORKTREES="$(printf '%s' "$WORKTREES" | tr '[:upper:]' '[:lower:]')" || fail 'could not create case-variant worktree path'
add_branch_worktree in-use-branch "$CASE_WORKTREES/in-use"
(cd "$CASE_WORKTREES/in-use" && exec sleep 300) &
PROCESS_PID=$!

CURRENT="$WORKTREES/current directory"
add_branch_worktree current-branch "$CURRENT"
printf 'current worktree\n' > "$CURRENT/current.txt"
git -C "$CURRENT" add current.txt
git -C "$CURRENT" commit -m 'current directory fixture' >/dev/null
git -C "$FIXTURE" merge --no-ff current-branch -m 'merge current directory fixture' >/dev/null

IGNORED_USER="$WORKTREES/ignored-user"
add_branch_worktree ignored-user-branch "$IGNORED_USER"
mkdir -p "$IGNORED_USER/imports"
printf 'user upload\n' > "$IGNORED_USER/imports/user-upload.csv"
git -C "$FIXTURE" merge --no-ff ignored-user-branch -m 'merge ignored user upload branch' >/dev/null

SECRET="$WORKTREES/secret"
add_branch_worktree secret-branch "$SECRET"
mkdir -p "$SECRET/config/private"
printf 'fixture secret\n' > "$SECRET/config/private/.env.local"
git -C "$FIXTURE" merge --no-ff secret-branch -m 'merge secret worktree branch' >/dev/null

LOG_EVIDENCE="$WORKTREES/log-evidence"
add_branch_worktree log-evidence-branch "$LOG_EVIDENCE"
mkdir -p "$LOG_EVIDENCE/docs/handoff/x"
printf 'evidence\n' > "$LOG_EVIDENCE/docs/handoff/x/codex.log"
git -C "$FIXTURE" merge --no-ff log-evidence-branch -m 'merge log evidence branch' >/dev/null

if ! command -v lsof >/dev/null 2>&1; then
  fail 'lsof is unavailable, so the required in-use process case cannot be verified in this environment'
fi
if ! lsof -d cwd -Fn >/dev/null 2>&1; then
  fail 'lsof -d cwd -Fn failed, so the required in-use process case cannot be verified in this environment'
fi
IN_USE_PHYSICAL="$(cd "$IN_USE" >/dev/null 2>&1 && /bin/pwd -P)" || fail "could not resolve physical in-use path: $IN_USE"
if ! lsof -d cwd -Fn 2>/dev/null | grep -F "n$IN_USE_PHYSICAL" >/dev/null; then
  fail 'lsof did not report the background process working directory; case k cannot be verified in this environment'
fi

WORKTREE_LIST_BEFORE="$(git -C "$FIXTURE" worktree list)" || fail 'could not capture fixture worktree list'
WORKTREE_PORCELAIN_BEFORE="$(git -C "$FIXTURE" worktree list --porcelain)" || fail 'could not capture fixture worktree records'
BRANCH_LIST_BEFORE="$(git -C "$FIXTURE" branch --list)" || fail 'could not capture fixture branches'
MAIN_COMMIT_BEFORE="$(git -C "$FIXTURE" rev-parse main)" || fail 'could not resolve fixture main commit'
if ! /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run > "$TEST_ROOT/dry-run.out" 2>&1; then
  cat "$TEST_ROOT/dry-run.out" >&2
  fail 'dry run failed'
fi
[ "$(git -C "$FIXTURE" worktree list)" = "$WORKTREE_LIST_BEFORE" ] || fail 'dry run changed the worktree list'
[ "$(git -C "$FIXTURE" worktree list --porcelain)" = "$WORKTREE_PORCELAIN_BEFORE" ] || fail 'dry run changed porcelain worktree state'
[ "$(git -C "$FIXTURE" branch --list)" = "$BRANCH_LIST_BEFORE" ] || fail 'dry run changed the branch list'
[ "$(git -C "$FIXTURE" rev-parse main)" = "$MAIN_COMMIT_BEFORE" ] || fail 'dry run changed main'
grep -Fq '[dry-run] remove '"$MERGED"' (branch merged-branch, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || { cat "$TEST_ROOT/dry-run.out" >&2; fail 'dry run did not identify the merged branch worktree'; }
grep -Fq '[dry-run] keep '"$CHERRY"': commits not in base' "$TEST_ROOT/dry-run.out" || fail 'dry run did not retain the cherry-picked branch with a distinct commit'
grep -Fq '[dry-run] keep '"$AHEAD"': commits not in base' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the unmerged commit'
grep -Fq '[dry-run] keep '"$TRACKED"': uncommitted changes' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the tracked modification'
grep -Fq '[dry-run] keep '"$UNTRACKED"': uncommitted changes: untracked.txt' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep and name the untracked file despite status.showUntrackedFiles=no'
grep -Fq '[dry-run] remove '"$IGNORED"' (branch ignored-branch, 2 ignored paths)' "$TEST_ROOT/dry-run.out" || { cat "$TEST_ROOT/dry-run.out" >&2; fail 'build-output ignored paths were not counted correctly'; }
grep -Fq '[dry-run] remove '"$DETACHED"' (detached, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || fail 'dry run did not identify detached worktree'
grep -Fq '[dry-run] remove '"$SPACED"' (branch spaced-branch, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || fail 'dry run did not preserve a spaced path'
grep -Fq '[dry-run] keep '"$IGNORED_USER"': ignored files: imports/user-upload.csv' "$TEST_ROOT/dry-run.out" || fail 'ignored user upload was not named and retained'
grep -Fq '[dry-run] keep '"$SECRET"': ignored files: config/private/.env.local' "$TEST_ROOT/dry-run.out" || fail 'nested .env secret was not named and retained'
grep -Fq '[dry-run] keep '"$LOG_EVIDENCE"': ignored files: docs/handoff/x/codex.log' "$TEST_ROOT/dry-run.out" || fail 'ignored log evidence was not named and retained'
grep -Fq '[dry-run] keep '"$LOCKED"': locked' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the locked worktree'
grep -Fq '[dry-run] prune '"$STALE"': directory missing' "$TEST_ROOT/dry-run.out" || fail 'dry run did not report the missing worktree for pruning'
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $STALE" || fail 'dry run removed stale worktree metadata'
grep -Fq '[dry-run] keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the worktree with a running process'
grep -Fq '[dry-run] remove '"$CURRENT"' (branch current-branch, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || fail 'dry run did not classify the current-directory candidate as removable'
grep -Fq 'Summary: would remove 5, kept 9, stale 1' "$TEST_ROOT/dry-run.out" || { cat "$TEST_ROOT/dry-run.out" >&2; fail 'dry-run summary counts were incorrect'; }
pass 'dry run reports decisions and leaves worktrees and branches unchanged'

/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'in-use-' > "$TEST_ROOT/case-in-use.out" 2>&1 || fail 'case-variant prune failed'
grep -Fq '[dry-run] keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/case-in-use.out" || fail 'case-variant lsof path was not recognized without --under'
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $CASE_WORKTREES/in-use" || fail 'Git did not record the case-variant worktree path'
pass 'case-variant Git path and lsof path still detect in-use worktrees without --under'

cp "$FIXTURE/scripts/lib.sh" "$TEST_ROOT/lib.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/lib.sh" <<'PY'
import sys
path = sys.argv[1]
with open(path, encoding="utf-8") as stream: source = stream.read()
old = '(cd -P "$1" >/dev/null 2>&1 && /bin/pwd -P)'
assert old in source, "canonical_dir mutant search did not match"
source = source.replace(old, 'printf "%s\\n" "$1"', 1)
with open(path, "w", encoding="utf-8") as stream: stream.write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --under "$CASE_WORKTREES" --branch-prefix 'in-use-' > "$TEST_ROOT/case-broken.out" 2>&1 || fail 'broken canonicalization fixture failed before assertion'
if grep -Fq '[dry-run] keep '"$IN_USE"': in use' "$TEST_ROOT/case-broken.out"; then fail 'case-variant test did not detect broken canonicalization'; fi
mv "$TEST_ROOT/lib.good.sh" "$FIXTURE/scripts/lib.sh"
pass 'case-variant assertion fails when cwd_in_use canonicalization is deliberately broken'

cp "$FIXTURE/scripts/lib.sh" "$TEST_ROOT/lib.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/lib.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
replacements = [
    ('target="$(canonical_dir "$target" 2>/dev/null)" || return 0', 'target="$target"'),
    ('cwd_real="$(canonical_dir "$cwd_path")" || return 0', 'cwd_real="$cwd_path"'),
    ('case "$cwd_real/" in "$target/"*) return 0 ;; esac', 'case "$cwd_path/" in "$target/"*) return 0 ;; esac'),
]
for old, new in replacements:
    assert old in source, "cwd_in_use mutant search did not match: " + old
    source = source.replace(old, new, 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'in-use-' > "$TEST_ROOT/case-raw-cwd-mutant.out" 2>&1 || fail 'raw cwd mutant failed before assertion'
if grep -Fq 'keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/case-raw-cwd-mutant.out"; then fail 'case-variant test did not detect raw cwd comparison mutant'; fi
if grep -Fq "keep $CASE_WORKTREES/in-use: in use" "$TEST_ROOT/case-raw-cwd-mutant.out"; then fail 'Git-recorded path assertion unexpectedly survived raw-path mutant'; fi
mv "$TEST_ROOT/lib.good.sh" "$FIXTURE/scripts/lib.sh"
pass 'Git-recorded path assertion is present with canonicalization and absent under raw-path mutant'

cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = 'if cwd_in_use "$path"; then'
assert old in source, "wt-prune exact-case mutant search did not match"
source = source.replace(old, '''if lsof -d cwd -Fn 2>/dev/null | grep -Fqx "n$path"; then''', 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'in-use-' > "$TEST_ROOT/case-prune-mutant.out" 2>&1 || fail 'exact-case wt-prune mutant failed before assertion'
if grep -Fq 'keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/case-prune-mutant.out"; then fail 'case-variant test did not detect wt-prune exact-case mutant'; fi
mv "$TEST_ROOT/prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
pass 'case-variant assertion trips the exact-case lsof match mutant in wt-prune'

if ! (cd "$CURRENT" && /bin/bash "$FIXTURE/scripts/wt-prune.sh") > "$TEST_ROOT/real-run.out" 2>&1; then
  cat "$TEST_ROOT/real-run.out" >&2
  fail 'real run failed'
fi
for path in "$MERGED" "$IGNORED" "$DETACHED" "$SPACED"; do
  [ ! -e "$path" ] || fail "expected worktree to be removed: $path"
done
for path in "$AHEAD" "$CHERRY" "$TRACKED" "$UNTRACKED" "$LOCKED" "$IN_USE" "$CURRENT" "$IGNORED_USER" "$SECRET" "$LOG_EVIDENCE"; do
  [ -d "$path" ] || fail "expected worktree to be kept: $path"
done
if git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $STALE"; then fail 'real run did not prune stale worktree metadata'; fi
for branch in merged-branch ignored-branch spaced-branch; do
  if git -C "$FIXTURE" show-ref --verify --quiet "refs/heads/$branch"; then fail "expected branch to be deleted: $branch"; fi
done
for branch in ahead-branch cherry-branch tracked-branch untracked-branch locked-branch in-use-branch current-branch ignored-user-branch secret-branch; do
  git -C "$FIXTURE" show-ref --verify --quiet "refs/heads/$branch" || fail "expected branch to be kept: $branch"
done
[ "$(git -C "$FIXTURE" rev-parse main)" = "$MAIN_COMMIT_BEFORE" ] || fail 'main branch moved unexpectedly'
[ -d "$FIXTURE/.git" ] || fail 'main worktree was removed'
grep -Fq 'keep '"$CURRENT"': current directory' "$TEST_ROOT/real-run.out" || fail 'real run did not preserve and report its current worktree'
grep -Fq 'prune '"$STALE"': directory missing' "$TEST_ROOT/real-run.out" || fail 'real run did not report the stale worktree for pruning'
grep -Fq 'keep '"$IGNORED_USER"': ignored files: imports/user-upload.csv' "$TEST_ROOT/real-run.out" || fail 'real run did not report the ignored upload'
grep -Fq 'keep '"$SECRET"': ignored files: config/private/.env.local' "$TEST_ROOT/real-run.out" || fail 'real run did not report nested environment file'
grep -Fq 'keep '"$LOG_EVIDENCE"': ignored files: docs/handoff/x/codex.log' "$TEST_ROOT/real-run.out" || fail 'real run did not preserve log evidence'
grep -Fq 'Summary: removed 4, kept 10, stale 1' "$TEST_ROOT/real-run.out" || fail 'real-run summary counts were incorrect'
pass 'real run removes ancestor, build-output-only ignored, detached, and spaced worktrees while retaining the cherry-pick'
pass 'real run preserves unmerged, modified, untracked, ignored-user-data, nested-env, locked, in-use, and current worktrees and prunes stale metadata'
pass 'main worktree and main branch remain untouched'
pass 'ancestor branches are pruned while cherry-picked branches are retained even when their patch matches'

UNREADABLE_WT="$WORKTREES/unreadable"
UNREADABLE_SIBLING="$WORKTREES/unreadable-sibling"
git -C "$FIXTURE" worktree add -b unreadable/candidate "$UNREADABLE_WT" main >/dev/null
mkdir -p "$UNREADABLE_WT/private"
printf 'secret\n' > "$UNREADABLE_WT/private/secret.db"
chmod 000 "$UNREADABLE_WT/private"
git -C "$FIXTURE" merge --no-ff unreadable/candidate -m 'merge unreadable candidate' >/dev/null
git -C "$FIXTURE" worktree add -b unreadable/sibling "$UNREADABLE_SIBLING" main >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix unreadable/ > "$TEST_ROOT/unreadable.out" 2>&1 || fail 'unreadable directory prune aborted'
chmod 700 "$UNREADABLE_WT/private"
grep -Fq "keep $UNREADABLE_WT: unreadable directory" "$TEST_ROOT/unreadable.out" || fail 'unreadable directory was not retained with its reason'
grep -Fq 'Summary:' "$TEST_ROOT/unreadable.out" || fail 'unreadable directory prevented the summary'
[ -d "$UNREADABLE_WT" ] && [ ! -e "$UNREADABLE_SIBLING" ] || fail 'unreadable scan did not keep the candidate and remove its merged sibling'
pass 'find errors keep unreadable worktrees and pruning continues for siblings'

SYMLINK_REAL="$TEST_ROOT/elsewhere/a"
mkdir -p "$(dirname "$SYMLINK_REAL")" "$WORKTREES"
git -C "$FIXTURE" worktree add -b symlink/unsafe "$SYMLINK_REAL" main >/dev/null
SYMLINK_ADMIN="$(git -C "$SYMLINK_REAL" rev-parse --absolute-git-dir)" || fail 'could not resolve symlink worktree admin directory'
printf 'gitdir: %s\n' "$SYMLINK_ADMIN" > "$SYMLINK_REAL/.git"
printf '%s\n' "$WORKTREES/a/.git" > "$SYMLINK_ADMIN/gitdir"
mkdir -p "$SYMLINK_REAL/packages/x/.git"
git -C "$SYMLINK_REAL/packages/x" init -b nested >/dev/null
git -C "$SYMLINK_REAL/packages/x" config user.name nested
git -C "$SYMLINK_REAL/packages/x" config user.email nested@example.test
printf 'nested\n' > "$SYMLINK_REAL/packages/x/file"
git -C "$SYMLINK_REAL/packages/x" add file
git -C "$SYMLINK_REAL/packages/x" commit -m nested >/dev/null
ln -s "$SYMLINK_REAL" "$WORKTREES/a"
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $WORKTREES/a" || fail 'Git did not record the symlinked worktree spelling'
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix symlink/ > "$TEST_ROOT/symlinked-path.out" 2>&1 || fail 'symlinked worktree prune failed'
grep -Fq "keep $WORKTREES/a: symlinked path" "$TEST_ROOT/symlinked-path.out" || fail 'symlinked worktree path was not retained'
[ -f "$SYMLINK_REAL/packages/x/.git/HEAD" ] && [ -f "$SYMLINK_REAL/packages/x/file" ] || fail 'symlink target nested repository was touched'
pass 'symlinked worktree records are kept without touching their physical target'

RACE_NESTED_WT="$WORKTREES/race-nested"
git -C "$FIXTURE" worktree add -b race/nested "$RACE_NESTED_WT" main >/dev/null
git -C "$FIXTURE" merge --no-ff race/nested -m 'merge nested race candidate' >/dev/null
RACE_NESTED_BIN="$TEST_ROOT/race-nested-bin"
mkdir -p "$RACE_NESTED_BIN"
cat > "$RACE_NESTED_BIN/lsof" <<'LSOF_NESTED_RACE'
#!/bin/sh
case "$*" in '-d cwd '*|*' -d cwd '*)
  count_file="$AYC_NESTED_LSOF_COUNT"
  count=0
  [ ! -f "$count_file" ] || count="$(cat "$count_file")"
  count=$((count + 1))
  printf '%s\n' "$count" > "$count_file"
  if [ "$count" -eq 2 ]; then mkdir -p "$AYC_NESTED_RACE_WT/packages/x/.git"; fi
  printf 'p123\ncfixture\nn/\n'
  ;;
*) exit 1 ;;
esac
LSOF_NESTED_RACE
chmod +x "$RACE_NESTED_BIN/lsof"
: > "$TEST_ROOT/nested-lsof-count"
(cd "$FIXTURE" && AYC_NESTED_RACE_WT="$RACE_NESTED_WT" AYC_NESTED_LSOF_COUNT="$TEST_ROOT/nested-lsof-count" PATH="$RACE_NESTED_BIN:$PATH" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix race/nested) > "$TEST_ROOT/nested-race.out" 2>&1 || fail 'nested-repository race run failed'
grep -Fq "keep $RACE_NESTED_WT: nested repository: packages/x" "$TEST_ROOT/nested-race.out" || fail 'nested repository created during the pre-delete recheck was not found'
[ -d "$RACE_NESTED_WT" ] || fail 'pre-delete nested repository race removed its worktree'
pass 'pre-delete recheck catches a nested repository created after the first inspection'

cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/symlink-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
start = source.index('is_symlinked_recorded_path() {')
end = source.index('\n}\n', start) + 3
assert end > start, "symlink mutant function end was not found"
source = source[:start] + 'is_symlinked_recorded_path() { return 1; }\n' + source[end:]
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --under "$WORKTREES" --branch-prefix symlink/ > "$TEST_ROOT/symlink-mutant.out" 2>&1 || fail 'symlink guard mutant failed before assertion'
if grep -Fq "keep $WORKTREES/a: symlinked path" "$TEST_ROOT/symlink-mutant.out"; then fail 'symlink path assertion did not detect the symlink mutant'; fi
mv "$TEST_ROOT/symlink-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
pass 'symlink-path assertion fails when the symlink component check is removed'

MERGE_BASELINE="$(git -C "$FIXTURE" rev-parse main)" || fail 'could not resolve merge fixture baseline'
MERGE_EVIL="$WORKTREES/merge-evil"
git -C "$FIXTURE" worktree add -b merge/evil "$MERGE_EVIL" "$MERGE_BASELINE" >/dev/null
printf 'main-side divergence\n' > "$FIXTURE/main-side.txt"
git -C "$FIXTURE" add main-side.txt
git -C "$FIXTURE" commit -m 'advance main for merge fixture' >/dev/null
git -C "$MERGE_EVIL" merge --no-ff --no-commit main >/dev/null
printf 'not covered by the merge base\n' > "$MERGE_EVIL/evil.txt"
git -C "$MERGE_EVIL" add evil.txt
git -C "$MERGE_EVIL" commit -m 'merge with extra evil file' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix merge/evil > "$TEST_ROOT/merge-evil.out" 2>&1 || fail 'merge-commit dry run failed'
grep -Fq "keep $MERGE_EVIL: commits not in base" "$TEST_ROOT/merge-evil.out" || fail 'merge commit containing extra content was not retained'
pass 'merge commit with extra content is retained'

WS_BASELINE="$(git -C "$FIXTURE" rev-parse main)" || fail 'could not resolve whitespace fixture baseline'
WS_WT="$WORKTREES/whitespace-only"
git -C "$FIXTURE" worktree add -b merge/whitespace "$WS_WT" "$WS_BASELINE" >/dev/null
printf 'base  \n' > "$WS_WT/tracked.txt"
git -C "$WS_WT" add tracked.txt
git -C "$WS_WT" commit -m 'two trailing spaces' >/dev/null
printf 'base \n' > "$FIXTURE/tracked.txt"
git -C "$FIXTURE" add tracked.txt
git -C "$FIXTURE" commit -m 'one trailing space' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix merge/whitespace > "$TEST_ROOT/merge-whitespace.out" 2>&1 || fail 'whitespace patch dry run failed'
grep -Fq "keep $WS_WT: commits not in base" "$TEST_ROOT/merge-whitespace.out" || fail 'whitespace-only patch difference was not retained'
pass 'whitespace-only diverged worktree is retained because its commit is not an ancestor'

ORPHAN_WT="$WORKTREES/orphan-history"
add_branch_worktree orphan/seed "$ORPHAN_WT"
git -C "$ORPHAN_WT" checkout --orphan orphan/unrelated >/dev/null 2>&1 || fail 'could not create orphan history'
git -C "$ORPHAN_WT" rm -rf --cached . >/dev/null 2>&1 || true
git -C "$ORPHAN_WT" clean -fdx >/dev/null
printf 'unrelated root\n' > "$ORPHAN_WT/orphan.txt"
git -C "$ORPHAN_WT" add orphan.txt
git -C "$ORPHAN_WT" commit -m 'unrelated orphan history' >/dev/null
ORPHAN_MERGED="$WORKTREES/orphan-merged"
add_branch_worktree orphan/merged "$ORPHAN_MERGED"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix orphan/ > "$TEST_ROOT/orphan-prune.out" 2>&1 || fail 'orphan history prune failed'
grep -Fq "keep $ORPHAN_WT: commits not in base" "$TEST_ROOT/orphan-prune.out" || fail 'orphan history was not retained'
[ ! -e "$ORPHAN_MERGED" ] || fail 'sibling ancestor worktree was not removed after orphan history'
pass 'orphan history is kept and does not block removal of a merged sibling'

BASE_HEAD_WT="$WORKTREES/base-head"
add_branch_worktree base/head "$BASE_HEAD_WT"
printf 'base HEAD candidate\n' > "$BASE_HEAD_WT/base-head.txt"
git -C "$BASE_HEAD_WT" add base-head.txt
git -C "$BASE_HEAD_WT" commit -m 'base HEAD unmerged commit' >/dev/null
for ref in HEAD @; do
  /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --base "$ref" --branch-prefix base/head > "$TEST_ROOT/base-${ref//@/at}.out" 2>&1 || fail "--base $ref dry run failed"
  grep -Fq "keep $BASE_HEAD_WT: commits not in base" "$TEST_ROOT/base-${ref//@/at}.out" || fail "--base $ref was resolved in the worker rather than ROOT"
done
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/base-head-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = 'git -C "$ROOT" merge-base --is-ancestor "$1" "$BASE_OID"'
assert old in source, "base-in-worktree mutant search did not match"
source = source.replace(old, 'git -C "$path" merge-base --is-ancestor "$1" "$BASE"', 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --base HEAD --branch-prefix base/head > "$TEST_ROOT/base-head-mutant.out" 2>&1 || fail 'base-in-worktree mutant failed before assertion'
mv "$TEST_ROOT/base-head-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
if grep -Fq "keep $BASE_HEAD_WT: commits not in base" "$TEST_ROOT/base-head-mutant.out"; then fail '--base HEAD test did not catch resolving HEAD inside a worktree'; fi
grep -Fq "remove $BASE_HEAD_WT" "$TEST_ROOT/base-head-mutant.out" || fail 'base-in-worktree mutant did not misclassify its candidate'
pass '--base HEAD regression detects base resolution inside the worker checkout'
BASE_HEAD_MERGED="$WORKTREES/base-head-merged"
add_branch_worktree base/head-merged "$BASE_HEAD_MERGED"
printf 'merged HEAD candidate\n' > "$BASE_HEAD_MERGED/base-head-merged.txt"
git -C "$BASE_HEAD_MERGED" add base-head-merged.txt
git -C "$BASE_HEAD_MERGED" commit -m 'base HEAD merged commit' >/dev/null
git -C "$FIXTURE" merge --no-ff base/head-merged -m 'merge for HEAD base test' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --base HEAD --branch-prefix base/head-merged > "$TEST_ROOT/base-head-merged.out" 2>&1 || fail '--base HEAD merged prune failed'
[ ! -e "$BASE_HEAD_MERGED" ] || fail '--base HEAD did not remove an ancestor worktree'
pass '--base HEAD and @ resolve in the main checkout for kept and merged worktrees'

/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --base main --branch-prefix base/head > "$TEST_ROOT/base-main-unambiguous.out" 2>&1 || fail 'plain --base main failed without a tag collision'
grep -Fq "keep $BASE_HEAD_WT: commits not in base" "$TEST_ROOT/base-main-unambiguous.out" || fail 'plain --base main did not use the branch base'
git -C "$FIXTURE" tag main main
set +e
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --base main > "$TEST_ROOT/base-ambiguous.out" 2>&1
AMBIGUOUS_BASE_STATUS=$?
set -e
[ "$AMBIGUOUS_BASE_STATUS" -eq 1 ] || fail '--base main accepted a branch/tag ambiguity'
grep -Fq 'ambiguous base: main' "$TEST_ROOT/base-ambiguous.out" || fail 'ambiguous base refusal was unclear'
git -C "$FIXTURE" tag -d main >/dev/null
pass 'base resolution accepts plain main and refuses a branch/tag name collision'

git -C "$FIXTURE" update-ref refs/heads/origin/main main
git -C "$FIXTURE" update-ref refs/remotes/origin/main main
set +e
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --base origin/main > "$TEST_ROOT/base-remote-ambiguous.out" 2>&1
REMOTE_AMBIGUOUS_STATUS=$?
set -e
[ "$REMOTE_AMBIGUOUS_STATUS" -eq 1 ] || fail 'branch/remote name collision was not refused as ambiguous'
grep -Fq 'ambiguous base: origin/main' "$TEST_ROOT/base-remote-ambiguous.out" || fail 'branch/remote ambiguity message was unclear'
pass 'base resolution refuses an ambiguous branch and remote-tracking name'

REPLACE_HEAD="$(git -C "$FIXTURE" rev-parse main)" || fail 'could not resolve replace-ref fixture head'
REPLACE_PARENT="$(git -C "$FIXTURE" rev-parse main^)" || fail 'could not resolve replace-ref fixture parent'
git -C "$FIXTURE" replace "$REPLACE_HEAD" "$REPLACE_PARENT"
set +e
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run > "$TEST_ROOT/replace-ref.out" 2>&1
REPLACE_STATUS=$?
set -e
git -C "$FIXTURE" replace -d "$REPLACE_HEAD" >/dev/null
[ "$REPLACE_STATUS" -eq 1 ] || fail 'wt-prune accepted a planted replace ref'
grep -Fq 'refusing replace refs or grafts' "$TEST_ROOT/replace-ref.out" || fail 'replace-ref refusal was unclear'
pass 'wt-prune refuses replace refs before classifying worktrees'

NESTED_REPO="$WORKTREES/nested-repository"
add_branch_worktree nested/repository "$NESTED_REPO"
mkdir -p "$NESTED_REPO/imports/dist/.git"
printf 'nested repo payload\n' > "$NESTED_REPO/imports/dist/report.csv"
git -C "$FIXTURE" merge --no-ff nested/repository -m 'merge nested repository fixture' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix nested/repository > "$TEST_ROOT/nested-repository.out" 2>&1 || fail 'nested repository dry run failed'
grep -Fq "keep $NESTED_REPO: nested repository: imports/dist" "$TEST_ROOT/nested-repository.out" || { cat "$TEST_ROOT/nested-repository.out" >&2; fail 'ignored nested repository was not identified'; }
PLAIN_DIST="$WORKTREES/plain-dist"
add_branch_worktree nested/plain-dist "$PLAIN_DIST"
mkdir -p "$PLAIN_DIST/dist"
printf 'build output\n' > "$PLAIN_DIST/dist/report.csv"
git -C "$FIXTURE" merge --no-ff nested/plain-dist -m 'merge plain dist fixture' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix nested/plain-dist > "$TEST_ROOT/plain-dist.out" 2>&1 || fail 'plain dist dry run failed'
grep -Fq "remove $PLAIN_DIST" "$TEST_ROOT/plain-dist.out" || fail 'plain ignored dist output was not removable'
pass 'nested repositories are retained while plain dist build output is removable'

TRACKED_NESTED="$WORKTREES/tracked-nested-repository"
add_branch_worktree nested/tracked "$TRACKED_NESTED"
mkdir -p "$TRACKED_NESTED/packages/x"
printf 'tracked source\n' > "$TRACKED_NESTED/packages/x/index.ts"
git -C "$TRACKED_NESTED" add packages/x/index.ts
git -C "$TRACKED_NESTED" commit -m 'add tracked nested repository source' >/dev/null
git -C "$FIXTURE" merge --no-ff nested/tracked -m 'merge tracked nested repository source' >/dev/null
git -C "$TRACKED_NESTED/packages/x" init >/dev/null
git -C "$TRACKED_NESTED/packages/x" config user.name Nested
git -C "$TRACKED_NESTED/packages/x" config user.email nested@example.test
git -C "$TRACKED_NESTED/packages/x" add index.ts
git -C "$TRACKED_NESTED/packages/x" commit -m nested >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix nested/tracked > "$TEST_ROOT/tracked-nested.out" 2>&1 || fail 'tracked nested repository dry run failed'
grep -Fq "keep $TRACKED_NESTED: nested repository: packages/x" "$TEST_ROOT/tracked-nested.out" || fail 'nested repository under tracked source was not retained'
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/nested-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = 'if nested_path="$(find "$physical_path/" -mindepth 2 -iname .git -prune -print -quit 2>"$TMP_ROOT/find-err")"; then'
assert old in source, "nested-find mutant search did not match"
source = source.replace(old, "if nested_path=''; then", 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix nested/tracked > "$TEST_ROOT/tracked-nested-mutant.out" 2>&1 || fail 'nested-find mutant run failed'
mv "$TEST_ROOT/nested-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
if grep -Fq "keep $TRACKED_NESTED: nested repository" "$TEST_ROOT/tracked-nested-mutant.out"; then fail 'nested repository assertion did not catch the find mutant'; fi
grep -Fq "remove $TRACKED_NESTED" "$TEST_ROOT/tracked-nested-mutant.out" || fail 'nested-find mutant did not make the tracked candidate removable'
pass 'tracked nested repositories are retained and the find mutant is detected'

SECRET_DB="$WORKTREES/env-secret"
add_branch_worktree env/secret "$SECRET_DB"
printf 'private database\n' > "$SECRET_DB/secret.db"
GIT_DIR="$FIXTURE/.git" GIT_WORK_TREE="$FIXTURE" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix env/secret > "$TEST_ROOT/git-env-secret.out" 2>&1 || fail 'wt-prune failed with inherited GIT_DIR and GIT_WORK_TREE'
grep -Fq "keep $SECRET_DB: ignored files: secret.db" "$TEST_ROOT/git-env-secret.out" || fail 'git environment variables hid the ignored secret from wt-prune'
pass 'wt-prune clears inherited Git repository variables and retains ignored secret.db'

IMPORTS_DIST="$WORKTREES/imports-dist"
add_branch_worktree imports/dist-test "$IMPORTS_DIST"
mkdir -p "$IMPORTS_DIST/imports/dist"
printf 'user file\n' > "$IMPORTS_DIST/imports/dist/report.csv"
git -C "$FIXTURE" merge --no-ff imports/dist-test -m 'merge imports dist fixture' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix imports/dist-test > "$TEST_ROOT/imports-dist.out" 2>&1 || fail 'imports/dist dry run failed'
grep -Fq "keep $IMPORTS_DIST: ignored files: imports/dist/report.csv" "$TEST_ROOT/imports-dist.out" || fail 'nested dist path was incorrectly classified as build output'
pass 'imports/dist/report.csv is retained because dist is not its first segment or basename'

workspace_candidate() {
  local suffix="$1" relative_path="$2" worktree="$WORKTREES/workspace-$1"
  add_branch_worktree "workspace/$suffix" "$worktree"
  candidate_parent="$(dirname "$worktree/$relative_path")" || fail "could not resolve parent for workspace candidate: $relative_path"
  mkdir -p "$candidate_parent" || fail "could not create parent for workspace candidate: $relative_path"
  printf 'ignored fixture\n' > "$worktree/$relative_path"
  git -C "$FIXTURE" merge --no-ff "workspace/$suffix" -m "merge workspace $suffix" >/dev/null
  printf '%s\n' "$worktree"
}
WORKSPACE_NODE_MODULES="$(workspace_candidate apps-node-modules apps/web/node_modules/.bin/next)" || fail 'could not create node_modules workspace candidate'
WORKSPACE_DB_DIST="$(workspace_candidate packages-db-dist packages/db/dist/index.js)" || fail 'could not create packages db dist workspace candidate'
WORKSPACE_WEB_NEXT="$(workspace_candidate apps-web-next apps/web/.next/cache/x)" || fail 'could not create apps web next workspace candidate'
WORKSPACE_SRC_DIST="$(workspace_candidate apps-src-dist apps/web/src/dist.txt)" || fail 'could not create apps source dist workspace candidate'
WORKSPACE_DB_IMPORTS_DIST="$(workspace_candidate packages-db-imports-dist packages/db/imports/dist/x)" || fail 'could not create packages db imports workspace candidate'
WORKSPACE_SRC_WEB_DIST="$(workspace_candidate src-web-dist src/web/dist/x)" || fail 'could not create src web dist workspace candidate'
WORKSPACE_IMPORTS_A_DIST="$(workspace_candidate imports-a-dist imports/a/dist/x)" || fail 'could not create imports a dist workspace candidate'
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix workspace/ > "$TEST_ROOT/workspace-builds.out" 2>&1 || fail 'workspace build-output classification failed'
for build_path in "$WORKSPACE_NODE_MODULES" "$WORKSPACE_DB_DIST" "$WORKSPACE_WEB_NEXT"; do
  grep -Fq "[dry-run] remove $build_path" "$TEST_ROOT/workspace-builds.out" || fail "workspace build path was not allowlisted: $build_path"
done
grep -Fq "[dry-run] keep $WORKSPACE_SRC_DIST: ignored files: apps/web/src/dist.txt" "$TEST_ROOT/workspace-builds.out" || fail 'apps/web/src/dist.txt was incorrectly allowlisted'
grep -Fq "[dry-run] keep $WORKSPACE_DB_IMPORTS_DIST: ignored files: packages/db/imports/dist/x" "$TEST_ROOT/workspace-builds.out" || fail 'packages/db/imports/dist/x was incorrectly allowlisted'
grep -Fq "[dry-run] keep $WORKSPACE_SRC_WEB_DIST: ignored files: src/web/dist/x" "$TEST_ROOT/workspace-builds.out" || fail 'src/web/dist/x was incorrectly allowlisted outside apps/ and packages/'
grep -Fq "[dry-run] keep $WORKSPACE_IMPORTS_A_DIST: ignored files: imports/a/dist/x" "$TEST_ROOT/workspace-builds.out" || fail 'imports/a/dist/x was incorrectly allowlisted outside apps/ and packages/'
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/workspace-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = 'return len(parts) >= 3 and parts[0] in {b"apps", b"packages"} and parts[2] in build_names'
assert old in source, "workspace-index mutant search did not match"
source = source.replace(old, 'return len(parts) >= 3 and parts[2] in build_names', 1)
assert source != open(path, encoding="utf-8").read(), "workspace-index mutant made no change"
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix workspace/ > "$TEST_ROOT/workspace-builds-mutant.out" 2>&1 || fail 'workspace-index mutant run failed'
mv "$TEST_ROOT/workspace-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
grep -Fq "[dry-run] remove $WORKSPACE_SRC_WEB_DIST" "$TEST_ROOT/workspace-builds-mutant.out" || fail 'workspace-index mutant did not misclassify src/web/dist/x'
grep -Fq "[dry-run] remove $WORKSPACE_IMPORTS_A_DIST" "$TEST_ROOT/workspace-builds-mutant.out" || fail 'workspace-index mutant did not misclassify imports/a/dist/x'
pass 'workspace package build outputs are allowlisted only at the third segment'

REF_FAILURE_WT="$WORKTREES/ref-enumeration-failure"
add_branch_worktree ref-enumeration/failure "$REF_FAILURE_WT"
printf 'merged ref failure candidate\n' > "$REF_FAILURE_WT/ref-failure.txt"
git -C "$REF_FAILURE_WT" add ref-failure.txt
git -C "$REF_FAILURE_WT" commit -m 'ref enumeration candidate' >/dev/null
git -C "$FIXTURE" merge --no-ff ref-enumeration/failure -m 'merge ref enumeration candidate' >/dev/null
REF_FAILURE_BIN="$TEST_ROOT/ref-failure-bin"
mkdir -p "$REF_FAILURE_BIN"
REAL_GIT="$(command -v git)" || fail 'could not locate git for branch-enumeration shim'
cat > "$REF_FAILURE_BIN/git" <<'GIT_FAIL_BRANCH_ENUM'
#!/bin/sh
case "$*" in
  *"for-each-ref --format=%(refname) refs/heads"*) exit 23 ;;
esac
exec "$AYC_REAL_GIT" "$@"
GIT_FAIL_BRANCH_ENUM
chmod +x "$REF_FAILURE_BIN/git"
AYC_REAL_GIT="$REAL_GIT" PATH="$REF_FAILURE_BIN:$PATH" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix ref-enumeration/ > "$TEST_ROOT/ref-enumeration-failure.out" 2>&1 || fail 'branch enumeration failure run failed'
grep -Fq "keep $REF_FAILURE_WT: could not list branches" "$TEST_ROOT/ref-enumeration-failure.out" || fail 'for-each-ref failure was not reported as could not list branches'
[ -d "$REF_FAILURE_WT" ] || fail 'branch enumeration failure removed its worktree'
pass 'branch enumeration failures keep the worktree with a distinct reason'

RACE_WT="$WORKTREES/race-cherry"
add_branch_worktree race/cherry "$RACE_WT"
printf 'already merged\n' > "$RACE_WT/race.txt"
git -C "$RACE_WT" add race.txt
git -C "$RACE_WT" commit -m 'initial race candidate' >/dev/null
git -C "$FIXTURE" merge --no-ff race/cherry -m 'merge initial race candidate' >/dev/null
RACE_BIN="$TEST_ROOT/race-bin"
mkdir -p "$RACE_BIN"
cat > "$RACE_BIN/lsof" <<'LSOF_RACE'
#!/bin/sh
count=0
[ ! -f "$AYC_LSOF_COUNT" ] || count="$(cat "$AYC_LSOF_COUNT")"
count=$((count + 1))
printf '%s\n' "$count" > "$AYC_LSOF_COUNT"
if [ "$count" -eq 2 ]; then
  printf 'racing commit\n' > "$AYC_RACE_WORKTREE/raced.txt"
  git -C "$AYC_RACE_WORKTREE" add raced.txt
  git -C "$AYC_RACE_WORKTREE" commit -m 'commit during prune' >/dev/null
fi
exec "$AYC_REAL_LSOF" "$@"
LSOF_RACE
chmod +x "$RACE_BIN/lsof"
REAL_LSOF="$(command -v lsof)" || fail 'could not locate lsof for race shim'
AYC_REAL_LSOF="$REAL_LSOF" AYC_LSOF_COUNT="$TEST_ROOT/lsof-count" AYC_RACE_WORKTREE="$RACE_WT" PATH="$RACE_BIN:$PATH" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix 'race/' > "$TEST_ROOT/race-prune.out" 2>&1 || { cat "$TEST_ROOT/race-prune.out" >&2; fail 'race prune failed'; }
grep -Fq "keep $RACE_WT: changed during run" "$TEST_ROOT/race-prune.out" || fail 'commit made during lsof recheck was not kept as changed during run'
RACE_HEAD="$(git -C "$RACE_WT" rev-parse HEAD)" || fail 'could not resolve racing worktree commit'
[ "$(git -C "$FIXTURE" rev-parse refs/heads/race/cherry)" = "$RACE_HEAD" ] || fail 'race branch ref did not retain the new commit'
[ -d "$RACE_WT" ] || fail 'race prune removed the changed worktree'
pass 'lsof-triggered commit during pruning is kept and its moved branch ref survives'

RACE_MUTANT_WT="$WORKTREES/race-mutant"
add_branch_worktree race/mutant "$RACE_MUTANT_WT"
printf 'already merged mutant\n' > "$RACE_MUTANT_WT/race-mutant.txt"
git -C "$RACE_MUTANT_WT" add race-mutant.txt
git -C "$RACE_MUTANT_WT" commit -m 'initial race mutant candidate' >/dev/null
git -C "$FIXTURE" merge --no-ff race/mutant -m 'merge initial race mutant candidate' >/dev/null
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/race-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
replacements = [
    ('if ! CURRENT_HEAD="$(git -C "$path" rev-parse --verify --quiet \'HEAD^{commit}\' 2>/dev/null)"; then\n    printf \'keep %s: no commit at HEAD\\n\' "$path"\n    KEPT=$((KEPT + 1))\n    continue\n  fi', 'CURRENT_HEAD="$RECORDED_HEAD"'),
    ('CURRENT_STATUS="$(git -C "$path" status --porcelain --untracked-files=all)" || die "could not recheck worktree status: $path"', 'CURRENT_STATUS=""'),
    ('if is_merged "$CURRENT_HEAD"; then', 'if true; then'),
]
for old, new in replacements:
    assert old in source, "race-check mutant search did not match: " + old
    source = source.replace(old, new, 1)
open(path, "w", encoding="utf-8").write(source)
PY
AYC_REAL_LSOF="$REAL_LSOF" AYC_LSOF_COUNT="$TEST_ROOT/lsof-mutant-count" AYC_RACE_WORKTREE="$RACE_MUTANT_WT" PATH="$RACE_BIN:$PATH" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix 'race/mutant' > "$TEST_ROOT/race-prune-mutant.out" 2>&1
mv "$TEST_ROOT/race-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
[ ! -d "$RACE_MUTANT_WT" ] || fail 'race mutant did not trigger the expected worktree removal'
grep -Fq "remove $RACE_MUTANT_WT (branch race/mutant kept: moved)" "$TEST_ROOT/race-prune-mutant.out" || fail 'CAS failure did not report that the moved branch was kept'
git -C "$FIXTURE" show-ref --verify --quiet refs/heads/race/mutant || fail 'race mutant removed the moved branch ref'
pass 'CAS branch movement after removal is reported and does not abort pruning'

DEPLOY_ROOT="$TEST_ROOT/deploy-root"
mkdir -p "$DEPLOY_ROOT"
DEPLOY_WT="$DEPLOY_ROOT/checkout"
add_branch_worktree deploy/inside "$DEPLOY_WT"
AYC_DEPLOY_DIR="$DEPLOY_ROOT" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'deploy/' > "$TEST_ROOT/deploy-prune-dry.out" 2>&1 || fail 'deploy candidate dry run failed'
grep -Fq "[dry-run] keep $DEPLOY_WT: inside deploy directory" "$TEST_ROOT/deploy-prune-dry.out" || fail 'dry run did not name an in-deploy candidate'
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/deploy-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = '  if [ "$IN_DEPLOY" -eq 1 ]; then\n    printf \'%skeep %s: inside deploy directory\\n\' "$prefix" "$path"\n    KEPT=$((KEPT + 1))\n    continue\n  fi\n'
assert old in source, "deploy mutant search did not match"
source = source.replace(old, '', 1)
open(path, "w", encoding="utf-8").write(source)
PY
AYC_DEPLOY_DIR="$DEPLOY_ROOT" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'deploy/' > "$TEST_ROOT/deploy-prune-mutant.out" 2>&1 || fail 'deploy-protection mutant dry run failed'
grep -Fq "[dry-run] remove $DEPLOY_WT" "$TEST_ROOT/deploy-prune-mutant.out" || fail 'deploy candidate test did not catch a mutant removing candidate protection'
mv "$TEST_ROOT/deploy-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
AYC_DEPLOY_DIR="$DEPLOY_ROOT" /bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix 'deploy/' > "$TEST_ROOT/deploy-prune.out" 2>&1 || fail 'deploy candidate prune failed'
grep -Fq "keep $DEPLOY_WT: inside deploy directory" "$TEST_ROOT/deploy-prune.out" || fail 'real prune did not keep an in-deploy candidate'
[ -d "$DEPLOY_WT" ] && git -C "$FIXTURE" show-ref --verify --quiet refs/heads/deploy/inside || fail 'in-deploy worktree or branch was removed'
pass 'main-copy wt-prune keeps deploy-root worktrees and its candidate-protection mutant is caught'

DEPLOY_HOME="$TEST_ROOT/deploy-home"
DEPLOY_CHECKOUT="$DEPLOY_HOME/Projects/ayc-deploy"
mkdir -p "$DEPLOY_CHECKOUT/scripts"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/wt-prune.sh" "$DEPLOY_CHECKOUT/scripts/"
git -C "$DEPLOY_CHECKOUT" init -b main >/dev/null
git -C "$DEPLOY_CHECKOUT" config user.name deploy-test
git -C "$DEPLOY_CHECKOUT" config user.email deploy@example.test
git -C "$DEPLOY_CHECKOUT" add scripts
git -C "$DEPLOY_CHECKOUT" commit -m deploy-fixture >/dev/null
DEPLOY_INVENTORY_BEFORE="$(find "$DEPLOY_CHECKOUT" -print | sort)" || fail 'could not inventory deploy fixture before refusal test'
set +e
(cd "$TEST_ROOT" && env -u AYC_MAIN_DIR -u AYC_DEPLOY_DIR -u AYC_OWNER_HOME HOME="$DEPLOY_HOME" /bin/bash "$DEPLOY_CHECKOUT/scripts/wt-prune.sh") > "$TEST_ROOT/self-deploy-prune.out" 2>&1
SELF_DEPLOY_STATUS=$?
set -e
[ "$SELF_DEPLOY_STATUS" -eq 1 ] || fail 'wt-prune ran from inside a deploy checkout'
grep -Fq 'wt-prune checkout is inside a protected deploy directory' "$TEST_ROOT/self-deploy-prune.out" || fail 'self-deploy refusal message was unclear'
[ "$DEPLOY_INVENTORY_BEFORE" = "$(find "$DEPLOY_CHECKOUT" -print | sort)" ] || fail 'wt-prune changed its deploy checkout'
pass 'wt-prune refuses its own deploy checkout and preserves its files'

OUTSIDE="$TEST_ROOT/outside/scope-target"
mkdir -p "$(dirname "$OUTSIDE")"
add_branch_worktree scope/outside "$OUTSIDE"
printf 'outside\n' > "$OUTSIDE/outside.txt"
git -C "$OUTSIDE" add outside.txt
git -C "$OUTSIDE" commit -m outside >/dev/null
git -C "$FIXTURE" merge --no-ff scope/outside -m 'merge outside scope branch' >/dev/null
OUTSIDE_STALE="$TEST_ROOT/outside/scope-stale"
add_branch_worktree scope/stale "$OUTSIDE_STALE"
rm -rf "$OUTSIDE_STALE"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix 'scope/' > "$TEST_ROOT/scoped.out" 2>&1 || fail 'scoped prune failed'
[ "$(grep -c '^prune ' "$TEST_ROOT/scoped.out" || true)" -eq 0 ] || fail 'scoped prune printed a stale entry outside --under'
[ -d "$OUTSIDE" ] || fail '--under removed a merged worktree outside its directory'
git -C "$FIXTURE" show-ref --verify --quiet refs/heads/scope/outside || fail '--under deleted an outside worktree branch'
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $OUTSIDE_STALE" || fail 'scoped prune removed out-of-scope stale metadata'
pass '--under and --branch-prefix leave matching worktrees and stale metadata outside scope untouched'

LOCKED_STALE="$WORKTREES/locked-missing"
add_branch_worktree locked-missing "$LOCKED_STALE"
git -C "$FIXTURE" worktree lock "$LOCKED_STALE"
rm -rf "$LOCKED_STALE"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix locked-missing > "$TEST_ROOT/locked-stale.out" 2>&1 || fail 'locked stale worktree check failed'
grep -Fq "keep $LOCKED_STALE: locked, directory missing" "$TEST_ROOT/locked-stale.out" || fail 'missing locked worktree was not identified as locked'
grep -Fq 'Summary: removed 0, kept 1, stale 0' "$TEST_ROOT/locked-stale.out" || { cat "$TEST_ROOT/locked-stale.out" >&2; fail 'locked stale worktree was counted as prunable'; }
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $LOCKED_STALE" || fail 'locked stale record was removed'
pass 'locked worktree with a missing directory is kept and excluded from prune counts'

SCOPED_STALE="$WORKTREES/scope-stale"
add_branch_worktree scope/inside-stale "$SCOPED_STALE"
rm -rf "$SCOPED_STALE"
COMMON_DIR="$(git -C "$FIXTURE" rev-parse --git-common-dir)" || fail 'could not resolve fixture common Git directory'
case "$COMMON_DIR" in /*) ;; *) COMMON_DIR="$FIXTURE/$COMMON_DIR" ;; esac
COMMON_DIR="$(cd -P "$COMMON_DIR" && /bin/pwd -P)" || fail 'could not resolve physical common Git directory'
/usr/bin/python3 - "$COMMON_DIR/worktrees" "$SCOPED_STALE/.git" <<'PY'
import os, sys
root, expected = sys.argv[1:]
for name in os.listdir(root):
    admin = os.path.join(root, name)
    marker = os.path.join(admin, "gitdir")
    if not os.path.isfile(marker):
        continue
    with open(marker, encoding="utf-8") as stream:
        value = stream.read().strip()
    if os.path.normpath(value if os.path.isabs(value) else os.path.join(admin, value)) == os.path.normpath(expected):
        with open(marker, "w", encoding="utf-8") as stream:
            stream.write(os.path.relpath(expected, admin) + "\n")
        break
else:
    raise SystemExit("could not find scoped stale admin record")
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix 'scope/' > "$TEST_ROOT/scoped-stale.out" 2>&1 || fail 'scoped stale prune failed'
grep -Fq "prune $SCOPED_STALE: directory missing" "$TEST_ROOT/scoped-stale.out" || fail 'scoped stale worktree was not reported as pruned'
if git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $SCOPED_STALE"; then fail 'scoped stale worktree metadata remains'; fi
git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $OUTSIDE_STALE" || fail 'scoped prune removed an out-of-scope stale registration'
pass 'scoped prune removes only the in-scope stale admin record'

if [ "$RELATIVE_SUPPORT" -eq 1 ]; then
  RELATIVE_STALE="$WORKTREES/relative-stale"
  git -C "$FIXTURE" worktree add --relative-paths -b scope/relative-stale "$RELATIVE_STALE" main >/dev/null 2>&1 || fail 'git advertises --relative-paths but cannot create the worktree'
  rm -rf "$RELATIVE_STALE"
  /bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix 'scope/relative-stale' > "$TEST_ROOT/relative-stale.out" 2>&1 || fail 'native relative-path stale prune failed'
  grep -Fq "prune $RELATIVE_STALE: directory missing" "$TEST_ROOT/relative-stale.out" || fail 'native relative gitdir record was not pruned'
  pass 'native relative gitdir records are resolved and pruned'
else
  printf 'NOTE git worktree add --relative-paths unavailable; hand-written relative gitdir fixture passed\n'
fi

NOTES="$WORKTREES/notes-untracked"
add_branch_worktree notes/untracked "$NOTES"
printf 'merged baseline\n' > "$NOTES/notes-base.txt"
git -C "$NOTES" add notes-base.txt
git -C "$NOTES" commit -m 'notes baseline' >/dev/null
git -C "$FIXTURE" merge --no-ff notes/untracked -m 'merge notes baseline' >/dev/null
printf 'untracked evidence\n' > "$NOTES/notes.txt"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix notes/untracked > "$TEST_ROOT/notes-untracked.out" 2>&1 || fail 'untracked-notes dry run failed'
grep -Fq "keep $NOTES: uncommitted changes: notes.txt" "$TEST_ROOT/notes-untracked.out" || fail 'merged worktree with untracked notes was not retained by name'
pass 'merged clean worktree with untracked notes is kept despite status.showUntrackedFiles=no'

NOTES_MUTANT="$WORKTREES/notes-mutant"
add_branch_worktree notes/mutant "$NOTES_MUTANT"
printf 'mutant baseline\n' > "$NOTES_MUTANT/notes-base.txt"
git -C "$NOTES_MUTANT" add notes-base.txt
git -C "$NOTES_MUTANT" commit -m 'mutant notes baseline' >/dev/null
git -C "$FIXTURE" merge --no-ff notes/mutant -m 'merge mutant notes baseline' >/dev/null
printf 'hidden untracked evidence\n' > "$NOTES_MUTANT/notes.txt"
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/untracked-flag.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
assert " --untracked-files=all" in source, "untracked-status mutant search did not match"
source = source.replace(" --untracked-files=all", "")
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix notes/mutant > "$TEST_ROOT/untracked-flag-mutant.out" 2>&1 || fail 'untracked flag mutant run failed'
mv "$TEST_ROOT/untracked-flag.good.sh" "$FIXTURE/scripts/wt-prune.sh"
grep -Fq "[dry-run] remove $NOTES_MUTANT" "$TEST_ROOT/untracked-flag-mutant.out" || fail 'item-1 test did not detect removal of --untracked-files=all'
pass 'untracked-notes test fails under a mutant that removes --untracked-files=all'

SKIP="$WORKTREES/skip-worktree"
add_branch_worktree index/skip "$SKIP"
printf 'index baseline\n' > "$SKIP/index-base.txt"
git -C "$SKIP" add index-base.txt
git -C "$SKIP" commit -m 'index baseline' >/dev/null
git -C "$FIXTURE" merge --no-ff index/skip -m 'merge index baseline' >/dev/null
git -C "$SKIP" update-index --skip-worktree tracked.txt
printf 'edited beneath skip-worktree\n' > "$SKIP/tracked.txt"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix index/skip > "$TEST_ROOT/skip-worktree.out" 2>&1 || fail 'skip-worktree dry run failed'
grep -Fq "keep $SKIP: skip-worktree or assume-unchanged files" "$TEST_ROOT/skip-worktree.out" || fail 'skip-worktree file was not retained'
pass 'skip-worktree index flag prevents clean classification'

ASSUME="$WORKTREES/assume-unchanged"
add_branch_worktree index/assume "$ASSUME"
printf 'assume baseline\n' > "$ASSUME/assume-base.txt"
git -C "$ASSUME" add assume-base.txt
git -C "$ASSUME" commit -m 'assume baseline' >/dev/null
git -C "$FIXTURE" merge --no-ff index/assume -m 'merge assume baseline' >/dev/null
git -C "$ASSUME" update-index --assume-unchanged tracked.txt
printf 'edited beneath assume-unchanged\n' > "$ASSUME/tracked.txt"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix index/assume > "$TEST_ROOT/assume-unchanged.out" 2>&1 || fail 'assume-unchanged dry run failed'
grep -Fq "keep $ASSUME: skip-worktree or assume-unchanged files" "$TEST_ROOT/assume-unchanged.out" || fail 'assume-unchanged file was not retained'
pass 'assume-unchanged index flag prevents clean classification'

git -C "$FIXTURE" checkout -b r/x main >/dev/null
SAME_BRANCH="$WORKTREES/same-branch"
git -C "$FIXTURE" worktree add -f "$SAME_BRANCH" r/x >/dev/null 2>&1 || fail 'could not create duplicate checkout of main branch'
MAIN_R_X_BEFORE="$(git -C "$FIXTURE" rev-parse HEAD)" || fail 'could not resolve main r/x commit'
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix r/ > "$TEST_ROOT/same-branch.out" 2>&1 || fail 'same-branch prune failed'
[ -d "$SAME_BRANCH" ] || fail 'duplicate checkout of a branch in use elsewhere was removed'
grep -Fq "keep $SAME_BRANCH: protected branch r/x" "$TEST_ROOT/same-branch.out" || fail 'duplicate checked-out branch was not named as protected'
[ "$(git -C "$FIXTURE" rev-parse HEAD)" = "$MAIN_R_X_BEFORE" ] || fail 'main worktree moved while pruning duplicate branch checkout'
git -C "$FIXTURE" show-ref --verify --quiet refs/heads/r/x || fail 'branch checked out in main was deleted'
git -C "$FIXTURE" checkout main >/dev/null
pass 'branch checked out in another worktree is retained with its protected-branch reason'

git -C "$FIXTURE" checkout -b feature >/dev/null
PROTECTED_MAIN_WT="$WORKTREES/protected-main"
git -C "$FIXTURE" worktree add "$PROTECTED_MAIN_WT" main >/dev/null 2>&1 || fail 'could not check out main while main checkout uses feature'
MAIN_BRANCH_BEFORE="$(git -C "$FIXTURE" rev-parse refs/heads/main)" || fail 'could not resolve protected main branch commit'
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --base HEAD --branch-prefix main > "$TEST_ROOT/protected-main.out" 2>&1 || fail 'protected main branch prune failed'
grep -Fq "keep $PROTECTED_MAIN_WT: protected branch main" "$TEST_ROOT/protected-main.out" || fail 'main branch worktree was not kept with --base HEAD'
[ -d "$PROTECTED_MAIN_WT" ] && [ "$(git -C "$FIXTURE" rev-parse refs/heads/main)" = "$MAIN_BRANCH_BEFORE" ] || fail 'main branch worktree or ref was removed'
pass 'main is protected when the main checkout is on feature and prune uses --base HEAD'
git -C "$FIXTURE" worktree remove "$PROTECTED_MAIN_WT"
git -C "$FIXTURE" checkout main >/dev/null

SUBMODULE_REPO="$TEST_ROOT/submodule-repo"
mkdir -p "$SUBMODULE_REPO"
git -C "$SUBMODULE_REPO" init -b main >/dev/null
git -C "$SUBMODULE_REPO" config user.name 'Submodule Test'
git -C "$SUBMODULE_REPO" config user.email 'submodule@example.test'
printf 'submodule data\n' > "$SUBMODULE_REPO/data.txt"
git -C "$SUBMODULE_REPO" add data.txt
git -C "$SUBMODULE_REPO" commit -m 'submodule base' >/dev/null
SUBMODULE_WT="$WORKTREES/with-submodule"
add_branch_worktree submodule/kept "$SUBMODULE_WT"
git -C "$SUBMODULE_WT" -c protocol.file.allow=always submodule add "$SUBMODULE_REPO" deps/module >/dev/null
git -C "$SUBMODULE_WT" add .gitmodules deps/module
git -C "$SUBMODULE_WT" commit -m 'add submodule' >/dev/null
git -C "$FIXTURE" merge --no-ff submodule/kept -m 'merge submodule fixture' >/dev/null
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix submodule/kept > "$TEST_ROOT/submodule.out" 2>&1 || fail 'submodule dry run failed'
grep -Fq "keep $SUBMODULE_WT: nested repository: deps/module" "$TEST_ROOT/submodule.out" || { cat "$TEST_ROOT/submodule.out" >&2; fail 'worktree with a nested submodule repository was not retained'; }
pass 'worktree with a gitlink submodule is retained as a nested repository'

MODULES_WT="$WORKTREES/modules-directory"
git -C "$FIXTURE" worktree add -b submodule/modules-directory "$MODULES_WT" "$FIXTURE_BASE" >/dev/null
MODULES_GIT_DIR="$(git -C "$MODULES_WT" rev-parse --absolute-git-dir)" || fail 'could not resolve modules fixture git directory'
mkdir -p "$MODULES_GIT_DIR/modules"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix submodule/modules-directory > "$TEST_ROOT/modules-directory.out" 2>&1 || fail 'modules-directory dry run failed'
grep -Fq "keep $MODULES_WT: submodules" "$TEST_ROOT/modules-directory.out" || fail '$git_dir/modules directory did not retain the worktree'
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/modules-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY_MUTANT'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = '[ -e "$git_dir/modules" ]'
assert old in source, "modules-directory mutant search did not match"
source = source.replace(old, 'false', 1)
open(path, "w", encoding="utf-8").write(source)
PY_MUTANT
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix submodule/modules-directory > "$TEST_ROOT/modules-directory-mutant.out" 2>&1 || fail 'modules-directory mutant dry run failed'
mv "$TEST_ROOT/modules-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
if grep -Fq "keep $MODULES_WT: submodules" "$TEST_ROOT/modules-directory-mutant.out"; then cat "$TEST_ROOT/modules-directory-mutant.out" >&2; fail '$git_dir/modules test did not catch the mutant'; fi
grep -Fq "remove $MODULES_WT" "$TEST_ROOT/modules-directory-mutant.out" || { cat "$TEST_ROOT/modules-directory-mutant.out" >&2; fail '$git_dir/modules mutant did not make its candidate removable'; }
pass '$git_dir/modules keeps worktrees and its false mutant is detected'

NO_COMMIT_REPO="$TEST_ROOT/no-commit-repo"
NO_COMMIT_WT="$TEST_ROOT/no-commit-worktrees"
mkdir -p "$NO_COMMIT_REPO/scripts" "$NO_COMMIT_WT"
cp "$ROOT/scripts/wt-prune.sh" "$ROOT/scripts/lib.sh" "$NO_COMMIT_REPO/scripts/"
git -C "$NO_COMMIT_REPO" init -b main >/dev/null
git -C "$NO_COMMIT_REPO" config user.name 'No Commit Test'
git -C "$NO_COMMIT_REPO" config user.email 'no-commit@example.test'
printf 'base\n' > "$NO_COMMIT_REPO/base.txt"
git -C "$NO_COMMIT_REPO" add base.txt
git -C "$NO_COMMIT_REPO" commit -m base >/dev/null
git -C "$NO_COMMIT_REPO" worktree add --orphan -b no-commit/unborn "$NO_COMMIT_WT/unborn" >/dev/null
git -C "$NO_COMMIT_REPO" worktree add -b no-commit/dangling "$NO_COMMIT_WT/dangling" main >/dev/null
DANGLING_ADMIN="$(git -C "$NO_COMMIT_WT/dangling" rev-parse --absolute-git-dir)" || fail 'could not resolve dangling worktree admin directory'
printf 'ref: refs/heads/gone\n' > "$DANGLING_ADMIN/HEAD"
git -C "$NO_COMMIT_REPO" worktree add -b no-commit/missing-object "$NO_COMMIT_WT/missing-object" main >/dev/null
MISSING_ADMIN="$(git -C "$NO_COMMIT_WT/missing-object" rev-parse --absolute-git-dir)" || fail 'could not resolve missing-object worktree admin directory'
printf 'ffffffffffffffffffffffffffffffffffffffff\n' > "$MISSING_ADMIN/HEAD"
git -C "$NO_COMMIT_REPO" worktree add -b no-commit/merged "$NO_COMMIT_WT/merged" main >/dev/null
printf 'merged sibling\n' > "$NO_COMMIT_WT/merged/merged.txt"
git -C "$NO_COMMIT_WT/merged" add merged.txt
git -C "$NO_COMMIT_WT/merged" commit -m merged >/dev/null
git -C "$NO_COMMIT_REPO" merge --no-ff no-commit/merged -m 'merge no-commit sibling' >/dev/null
(cd "$NO_COMMIT_REPO" && AYC_MAIN_DIR="$NO_COMMIT_REPO" /bin/bash scripts/wt-prune.sh --under "$NO_COMMIT_WT") > "$TEST_ROOT/no-commit.out" 2>&1 || fail 'unborn and dangling HEAD prune run failed'
grep -Fq "keep $NO_COMMIT_WT/unborn: no commit at HEAD" "$TEST_ROOT/no-commit.out" || fail 'orphan worktree was not kept without a commit at HEAD'
grep -Fq "keep $NO_COMMIT_WT/dangling: no commit at HEAD" "$TEST_ROOT/no-commit.out" || fail 'dangling symbolic HEAD was not kept without a commit'
grep -Fq "keep $NO_COMMIT_WT/missing-object: no commit at HEAD" "$TEST_ROOT/no-commit.out" || fail 'missing-object HEAD was not kept'
[ ! -e "$NO_COMMIT_WT/merged" ] || fail 'merged sibling was not removed alongside no-commit worktrees'
grep -Fq 'Summary: removed 1, kept 3, stale 0' "$TEST_ROOT/no-commit.out" || fail 'no-commit run did not continue through all candidates and print its summary'
pass 'unborn, dangling and missing-object HEADs are kept while a merged sibling is removed'

MISSING_REPO="$TEST_ROOT/missing-object-repo"
MISSING_WT="$TEST_ROOT/missing-object-worktrees/candidate"
MISSING_BIN="$TEST_ROOT/missing-object-bin"
mkdir -p "$MISSING_REPO/scripts" "$MISSING_BIN"
cp "$ROOT/scripts/wt-prune.sh" "$ROOT/scripts/lib.sh" "$MISSING_REPO/scripts/"
git -C "$MISSING_REPO" init -b main >/dev/null
git -C "$MISSING_REPO" config user.name 'Missing Object Test'
git -C "$MISSING_REPO" config user.email 'missing-object@example.test'
printf 'base object\n' > "$MISSING_REPO/base.txt"
git -C "$MISSING_REPO" add base.txt
git -C "$MISSING_REPO" commit -m base >/dev/null
MISSING_BASE_OID="$(git -C "$MISSING_REPO" rev-parse main)" || fail 'could not resolve missing-object fixture base'
MISSING_OBJECT_PATH="$MISSING_REPO/.git/objects/${MISSING_BASE_OID:0:2}/${MISSING_BASE_OID:2}"
[ -f "$MISSING_OBJECT_PATH" ] || fail 'missing-object test requires a loose base commit object'
git -C "$MISSING_REPO" worktree add -b missing/object "$MISSING_WT" main >/dev/null
printf 'worker commit\n' > "$MISSING_WT/worker.txt"
git -C "$MISSING_WT" add worker.txt
git -C "$MISSING_WT" commit -m worker >/dev/null
cat > "$MISSING_BIN/lsof" <<'LSOF_MISSING'
#!/bin/sh
if [ ! -e "$AYC_MISSING_OBJECT_MARKER" ]; then
  rm -f "$AYC_MISSING_OBJECT_PATH"
  touch "$AYC_MISSING_OBJECT_MARKER"
fi
exec "$AYC_REAL_LSOF" "$@"
LSOF_MISSING
chmod +x "$MISSING_BIN/lsof"
AYC_MAIN_DIR="$MISSING_REPO" AYC_MISSING_OBJECT_PATH="$MISSING_OBJECT_PATH" AYC_MISSING_OBJECT_MARKER="$TEST_ROOT/missing-object-deleted" AYC_REAL_LSOF="$REAL_LSOF" PATH="$MISSING_BIN:$PATH" /bin/bash "$MISSING_REPO/scripts/wt-prune.sh" --dry-run > "$TEST_ROOT/missing-object.out" 2>&1 || fail 'missing base object caused wt-prune to abort'
grep -Fq "keep $MISSING_WT: commits not in base" "$TEST_ROOT/missing-object.out" || fail 'missing comparison object was not retained'
grep -Fq 'Summary:' "$TEST_ROOT/missing-object.out" || fail 'missing comparison object prevented summary output'
pass 'missing comparison object is kept without aborting the prune run'


git -C "$FIXTURE" switch feature >/dev/null
MAIN_CASE_WT="$WORKTREES/case-Main"
FEATURE_CASE_WT="$WORKTREES/case-Feature"
git -C "$FIXTURE" worktree add "$MAIN_CASE_WT" main >/dev/null
MAIN_CASE_ADMIN="$(git -C "$MAIN_CASE_WT" rev-parse --absolute-git-dir)" || fail 'could not resolve case-main worktree admin directory'
printf 'ref: refs/heads/Main\n' > "$MAIN_CASE_ADMIN/HEAD"
git -C "$FIXTURE" worktree add --force "$FEATURE_CASE_WT" feature >/dev/null
FEATURE_CASE_ADMIN="$(git -C "$FEATURE_CASE_WT" rev-parse --absolute-git-dir)" || fail 'could not resolve case-feature worktree admin directory'
printf 'ref: refs/heads/Feature\n' > "$FEATURE_CASE_ADMIN/HEAD"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" > "$TEST_ROOT/case-branches.out" 2>&1 || fail 'case-insensitive protected branch prune failed'
grep -Fq "keep $MAIN_CASE_WT: protected branch Main" "$TEST_ROOT/case-branches.out" || fail 'case variant of main was not protected'
grep -Fq "keep $FEATURE_CASE_WT: protected branch Feature" "$TEST_ROOT/case-branches.out" || fail 'case variant of a branch checked out in the main worktree was not protected'
git -C "$FIXTURE" show-ref --verify --quiet refs/heads/main || fail 'case-insensitive pruning deleted refs/heads/main'
git -C "$FIXTURE" show-ref --verify --quiet refs/heads/feature || fail 'case-insensitive pruning deleted refs/heads/feature'
pass 'case-insensitive protected branches Main and Feature are kept with their refs'
cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/case-fold-prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
old = 'fold_ref_name() { printf \'%s\' "$1" | tr \'[:upper:]\' \'[:lower:]\'; }'
assert old in source, "case-insensitive branch mutant search did not match"
source = source.replace(old, 'fold_ref_name() { printf \'%s\' "$1"; }', 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --branch-prefix Main > "$TEST_ROOT/case-branch-mutant.out" 2>&1 || fail 'case-fold branch mutant failed before assertion'
if grep -Fq "keep $MAIN_CASE_WT: protected branch Main" "$TEST_ROOT/case-branch-mutant.out"; then cat "$TEST_ROOT/case-branch-mutant.out" >&2; fail 'case-insensitive branch test did not detect the case-fold mutant'; fi
mv "$TEST_ROOT/case-fold-prune.good.sh" "$FIXTURE/scripts/wt-prune.sh"
pass 'case-insensitive protected branch assertion fails under the case-fold mutant'
