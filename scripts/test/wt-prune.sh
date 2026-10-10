#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null 2>&1 && pwd -P)"
TEST_ROOT="$(cd "$(mktemp -d)" >/dev/null 2>&1 && pwd -P)"
PROCESS_PID=''
cleanup() {
  if [ -n "$PROCESS_PID" ]; then kill "$PROCESS_PID" >/dev/null 2>&1 || true; wait "$PROCESS_PID" 2>/dev/null || true; fi
  rm -rf "$TEST_ROOT"
}
trap cleanup EXIT
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

FIXTURE="$TEST_ROOT/repo"
mkdir -p "$FIXTURE/scripts"
cp "$ROOT/scripts/wt-prune.sh" "$FIXTURE/scripts/wt-prune.sh"
cp "$ROOT/scripts/lib.sh" "$FIXTURE/scripts/lib.sh"
chmod +x "$FIXTURE/scripts/wt-prune.sh"
git -C "$FIXTURE" init -b main >/dev/null
git -C "$FIXTURE" config user.name 'WT Prune Test'
git -C "$FIXTURE" config user.email 'wt-prune@example.test'
printf 'node_modules/\n.next/\n.env*\nimports/\n*.log\n' > "$FIXTURE/.gitignore"
printf 'base\n' > "$FIXTURE/tracked.txt"
git -C "$FIXTURE" add .gitignore tracked.txt
git -C "$FIXTURE" commit -m 'initial main' >/dev/null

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
CHERRY_COMMIT="$(git -C "$CHERRY" rev-parse HEAD)"
git -C "$FIXTURE" cherry-pick "$CHERRY_COMMIT" >/dev/null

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
mkdir -p "$IGNORED/node_modules" "$IGNORED/apps/web/.next"
printf 'ignored\n' > "$IGNORED/node_modules/x"
printf 'build output\n' > "$IGNORED/apps/web/.next/y"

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
CASE_WORKTREES="$(printf '%s' "$WORKTREES" | tr '[:upper:]' '[:lower:]')"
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
IN_USE_PHYSICAL="$(cd "$IN_USE" >/dev/null 2>&1 && /bin/pwd -P)"
if ! lsof -d cwd -Fn 2>/dev/null | grep -F "n$IN_USE_PHYSICAL" >/dev/null; then
  fail 'lsof did not report the background process working directory; case k cannot be verified in this environment'
fi

WORKTREE_LIST_BEFORE="$(git -C "$FIXTURE" worktree list)"
WORKTREE_PORCELAIN_BEFORE="$(git -C "$FIXTURE" worktree list --porcelain)"
BRANCH_LIST_BEFORE="$(git -C "$FIXTURE" branch --list)"
MAIN_COMMIT_BEFORE="$(git -C "$FIXTURE" rev-parse main)"
if ! /bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run > "$TEST_ROOT/dry-run.out" 2>&1; then
  cat "$TEST_ROOT/dry-run.out" >&2
  fail 'dry run failed'
fi
[ "$(git -C "$FIXTURE" worktree list)" = "$WORKTREE_LIST_BEFORE" ] || fail 'dry run changed the worktree list'
[ "$(git -C "$FIXTURE" worktree list --porcelain)" = "$WORKTREE_PORCELAIN_BEFORE" ] || fail 'dry run changed porcelain worktree state'
[ "$(git -C "$FIXTURE" branch --list)" = "$BRANCH_LIST_BEFORE" ] || fail 'dry run changed the branch list'
[ "$(git -C "$FIXTURE" rev-parse main)" = "$MAIN_COMMIT_BEFORE" ] || fail 'dry run changed main'
grep -Fq '[dry-run] remove '"$MERGED"' (branch merged-branch, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || { cat "$TEST_ROOT/dry-run.out" >&2; fail 'dry run did not identify the merged branch worktree'; }
grep -Fq '[dry-run] remove '"$CHERRY"' (branch cherry-branch, 0 ignored paths)' "$TEST_ROOT/dry-run.out" || fail 'dry run did not identify the cherry-picked branch worktree'
grep -Fq '[dry-run] keep '"$AHEAD"': 1 commits not in main' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the unmerged commit'
grep -Fq '[dry-run] keep '"$TRACKED"': uncommitted changes' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the tracked modification'
grep -Fq '[dry-run] keep '"$UNTRACKED"': uncommitted changes' "$TEST_ROOT/dry-run.out" || fail 'dry run did not keep the untracked file'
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
grep -Fq 'Summary: would remove 6, kept 8, stale 1' "$TEST_ROOT/dry-run.out" || { cat "$TEST_ROOT/dry-run.out" >&2; fail 'dry-run summary counts were incorrect'; }
pass 'dry run reports decisions and leaves worktrees and branches unchanged'

/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'in-use-' > "$TEST_ROOT/case-in-use.out" 2>&1 || fail 'case-variant prune failed'
grep -Fq '[dry-run] keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/case-in-use.out" || fail 'case-variant lsof path was not recognized without --under'
pass 'case-variant Git path and lsof path still detect in-use worktrees without --under'

cp "$FIXTURE/scripts/lib.sh" "$TEST_ROOT/lib.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/lib.sh" <<'PY'
import sys
path = sys.argv[1]
with open(path, encoding="utf-8") as stream: source = stream.read()
source = source.replace('(cd -P "$1" >/dev/null 2>&1 && /bin/pwd -P)', 'printf "%s\\n" "$1"', 1)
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
source = source.replace('target="$(canonical_dir "$target" 2>/dev/null)" || return 0', 'target="$target"', 1)
source = source.replace('cwd_real="$(canonical_dir "$cwd_path")" || return 0', 'cwd_real="$cwd_path"', 1)
source = source.replace('case "$cwd_real/" in "$target/"*) return 0 ;; esac', 'case "$cwd_path/" in "$target/"*) return 0 ;; esac', 1)
open(path, "w", encoding="utf-8").write(source)
PY
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --dry-run --branch-prefix 'in-use-' > "$TEST_ROOT/case-raw-cwd-mutant.out" 2>&1 || fail 'raw cwd mutant failed before assertion'
if grep -Fq 'keep '"$CASE_WORKTREES/in-use"': in use' "$TEST_ROOT/case-raw-cwd-mutant.out"; then fail 'case-variant test did not detect raw cwd comparison mutant'; fi
mv "$TEST_ROOT/lib.good.sh" "$FIXTURE/scripts/lib.sh"
pass 'case-variant assertion trips the raw case-sensitive cwd_path mutant'

cp "$FIXTURE/scripts/wt-prune.sh" "$TEST_ROOT/prune.good.sh"
/usr/bin/python3 - "$FIXTURE/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
source = source.replace('if cwd_in_use "$path"; then', '''if lsof -d cwd -Fn 2>/dev/null | grep -Fqx "n$path"; then''')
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
for path in "$MERGED" "$CHERRY" "$IGNORED" "$DETACHED" "$SPACED"; do
  [ ! -e "$path" ] || fail "expected worktree to be removed: $path"
done
for path in "$AHEAD" "$TRACKED" "$UNTRACKED" "$LOCKED" "$IN_USE" "$CURRENT" "$IGNORED_USER" "$SECRET" "$LOG_EVIDENCE"; do
  [ -d "$path" ] || fail "expected worktree to be kept: $path"
done
if git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $STALE"; then fail 'real run did not prune stale worktree metadata'; fi
for branch in merged-branch cherry-branch ignored-branch spaced-branch; do
  if git -C "$FIXTURE" show-ref --verify --quiet "refs/heads/$branch"; then fail "expected branch to be deleted: $branch"; fi
done
for branch in ahead-branch tracked-branch untracked-branch locked-branch in-use-branch current-branch ignored-user-branch secret-branch; do
  git -C "$FIXTURE" show-ref --verify --quiet "refs/heads/$branch" || fail "expected branch to be kept: $branch"
done
[ "$(git -C "$FIXTURE" rev-parse main)" = "$MAIN_COMMIT_BEFORE" ] || fail 'main branch moved unexpectedly'
[ -d "$FIXTURE/.git" ] || fail 'main worktree was removed'
grep -Fq 'keep '"$CURRENT"': current directory' "$TEST_ROOT/real-run.out" || fail 'real run did not preserve and report its current worktree'
grep -Fq 'prune '"$STALE"': directory missing' "$TEST_ROOT/real-run.out" || fail 'real run did not report the stale worktree for pruning'
grep -Fq 'keep '"$IGNORED_USER"': ignored files: imports/user-upload.csv' "$TEST_ROOT/real-run.out" || fail 'real run did not report the ignored upload'
grep -Fq 'keep '"$SECRET"': ignored files: config/private/.env.local' "$TEST_ROOT/real-run.out" || fail 'real run did not report nested environment file'
grep -Fq 'keep '"$LOG_EVIDENCE"': ignored files: docs/handoff/x/codex.log' "$TEST_ROOT/real-run.out" || fail 'real run did not preserve log evidence'
grep -Fq 'Summary: removed 5, kept 9, stale 1' "$TEST_ROOT/real-run.out" || fail 'real-run summary counts were incorrect'
pass 'real run removes merged, cherry-picked, build-output-only ignored, detached, and spaced worktrees'
pass 'real run preserves unmerged, modified, untracked, ignored-user-data, nested-env, locked, in-use, and current worktrees and prunes stale metadata'
pass 'main worktree and main branch remain untouched'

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

SCOPED_STALE="$WORKTREES/scope-stale"
add_branch_worktree scope/inside-stale "$SCOPED_STALE"
rm -rf "$SCOPED_STALE"
/bin/bash "$FIXTURE/scripts/wt-prune.sh" --under "$WORKTREES" --branch-prefix 'scope/' > "$TEST_ROOT/scoped-stale.out" 2>&1 || fail 'scoped stale prune failed'
grep -Fq "prune $SCOPED_STALE: directory missing" "$TEST_ROOT/scoped-stale.out" || fail 'scoped stale worktree was not reported as pruned'
if git -C "$FIXTURE" worktree list --porcelain | grep -Fqx "worktree $SCOPED_STALE"; then fail 'scoped stale worktree metadata remains'; fi
pass 'scoped prune runs git worktree prune for in-scope missing directories'
