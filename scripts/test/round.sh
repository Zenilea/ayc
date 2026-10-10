#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null 2>&1 && pwd -P)"
[ "$(uname -s)" = Darwin ] || { printf 'SKIP round.sh: footprint guard requires APFS\n'; exit 0; }
if trap -p INT | grep -Eq "trap -- '' (INT|SIGINT)$"; then
  printf 'NOTE round.sh: INT signal case skipped because the test shell ignores SIGINT\n'
  SKIP_INT_TEST=1
else
  trap - INT
  SKIP_INT_TEST=0
fi
TEST_ROOT="$(cd "$(mktemp -d)" >/dev/null 2>&1 && pwd -P)"
ROUND_PID=''
SLEEP_PID=''
WORKER_PGID=''
SLEEP_PID_FILE=''
ROUND_PID_FILE=''
cleanup() {
  if [ -z "$SLEEP_PID" ] && [ -n "$SLEEP_PID_FILE" ] && [ -s "$SLEEP_PID_FILE" ]; then SLEEP_PID="$(cat "$SLEEP_PID_FILE")"; fi
  if [ -z "$ROUND_PID" ] && [ -n "$ROUND_PID_FILE" ] && [ -s "$ROUND_PID_FILE" ]; then ROUND_PID="$(cat "$ROUND_PID_FILE")"; fi
  if [ -n "$ROUND_PID" ]; then
    if [ -n "$SLEEP_PID" ]; then kill -9 "$SLEEP_PID" >/dev/null 2>&1 || true; fi
    kill -9 "$ROUND_PID" >/dev/null 2>&1 || true
    wait "$ROUND_PID" 2>/dev/null || true
  fi
  if [ -n "$WORKER_PGID" ]; then kill -9 -- -"$WORKER_PGID" >/dev/null 2>&1 || true; fi
  if [ -n "$SLEEP_PID" ]; then kill -9 "$SLEEP_PID" >/dev/null 2>&1 || true; fi
  rm -rf "$TEST_ROOT"
}
trap cleanup EXIT INT TERM
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

T="$TEST_ROOT/repo"
WT_DIR="$TEST_ROOT/WT-UPPER"
DEPLOY="$TEST_ROOT/deploy"
HOME_FIXTURE="$TEST_ROOT/home"
OWNER_HOME="$TEST_ROOT/owner-home"
BIN="$TEST_ROOT/bin"
PNPM_CALLS="$TEST_ROOT/pnpm.calls"
NODE_CALLS="$TEST_ROOT/node.calls"
mkdir -p "$T/scripts/test" "$WT_DIR" "$DEPLOY/apps/web/.next" "$HOME_FIXTURE/Projects/ayc-deploy/apps/web/.next" "$OWNER_HOME/Projects/ayc-deploy/apps/web/.next" "$BIN" "$TEST_ROOT/data" "$TEST_ROOT/store" "$TEST_ROOT/deploy-override/apps/web/.next"
for script in lib.sh footprint.sh footprint-guard.sh wt-prune.sh round.sh; do cp "$ROOT/scripts/$script" "$T/scripts/$script"; done
mkdir -p "$T/scripts/test"
cp "$ROOT/scripts/test/round.sh" "$T/scripts/test/round.sh"
printf 'deploy output\n' > "$DEPLOY/apps/web/.next/keep"
printf 'default deploy output\n' > "$HOME_FIXTURE/Projects/ayc-deploy/apps/web/.next/keep"
printf 'owner deploy output\n' > "$OWNER_HOME/Projects/ayc-deploy/apps/web/.next/keep"
printf 'override deploy output\n' > "$TEST_ROOT/deploy-override/apps/web/.next/keep"
cat > "$BIN/pnpm" <<'PNPM'
#!/bin/sh
printf '%s\n' "$*" >> "$AYC_TEST_PNPM_CALLS"
mkdir -p node_modules
touch node_modules/.pnpm-shim
mkdir -p apps/web/node_modules/.bin packages/db/dist
touch apps/web/node_modules/.bin/x packages/db/dist/x
PNPM
chmod +x "$BIN/pnpm"
cat > "$BIN/node" <<'NODE'
#!/bin/sh
printf '%s\n' "$*" >> "$AYC_TEST_NODE_CALLS"
NODE
chmod +x "$BIN/node"
git -C "$T" init -b main >/dev/null
git -C "$T" config user.name 'Round Test'
git -C "$T" config user.email 'round@example.test'
printf 'node_modules/\n.next/\ndist/\n.runs/\n' > "$T/.gitignore"
mkdir -p "$T/packages/content" "$T/apps/web"
touch "$T/packages/content/.keep" "$T/apps/web/.keep"
git -C "$T" add .gitignore packages/content/.keep apps/web/.keep
git -C "$T" commit -m 'fixture base' >/dev/null
BASE_COMMIT="$(git -C "$T" rev-parse main)"
export HOME="$HOME_FIXTURE" AYC_WT_DIR="$WT_DIR" AYC_DEPLOY_DIR="$DEPLOY"
export AYC_DATA_DIR="$TEST_ROOT/data" AYC_PNPM_STORE="$TEST_ROOT/store" AYC_TEST_PNPM_CALLS="$PNPM_CALLS" AYC_TEST_NODE_CALLS="$NODE_CALLS"
export PATH="$BIN:$PATH" AYC_MAIN_DIR="$T" AYC_BUDGET_REAL_GB=8 AYC_BUDGET_FREE_GB=0 AYC_BUDGET_SHOWN_GB=20

OTHER_GIT="$TEST_ROOT/other-git"
mkdir -p "$OTHER_GIT"
git -C "$OTHER_GIT" init -b elsewhere >/dev/null
(cd "$T" && env GIT_DIR="$OTHER_GIT/.git" GIT_WORK_TREE="$OTHER_GIT" bash scripts/round.sh open 2026-10-10-git-env) > "$TEST_ROOT/git-env-open.out" 2>&1 || fail 'round open honored inherited GIT_DIR/GIT_WORK_TREE'
[ -f "$T/.runs/2026-10-10-git-env/round.json" ] || fail 'round open with inherited Git environment did not create round metadata'
(cd "$T" && bash scripts/round.sh close 2026-10-10-git-env) > "$TEST_ROOT/git-env-close.out" 2>&1 || fail 'round close after inherited Git environment failed'
pass 'round open and close clear inherited GIT_DIR and GIT_WORK_TREE'

PROTECT_ROUND='2026-10-10-protect'
protected_inventory() { find "$DEPLOY" "$HOME_FIXTURE/Projects/ayc-deploy" "$OWNER_HOME/Projects/ayc-deploy" "$TEST_ROOT/deploy-override" -print | sort; }
PROTECTED_BEFORE="$(protected_inventory)"
CASE_DEPLOY="$(printf '%s' "$DEPLOY" | tr '[:lower:]' '[:upper:]')"
ln -s "$DEPLOY" "$TEST_ROOT/deploy-link"
for bad_wt in "$DEPLOY" "$CASE_DEPLOY" "$TEST_ROOT/deploy-override/worktrees" "$TEST_ROOT/deploy-link/worktrees"; do
  if [ "$bad_wt" = "$TEST_ROOT/deploy-override/worktrees" ]; then
    set +e
    (cd "$T" && AYC_WT_DIR="$bad_wt" AYC_DEPLOY_DIR="$TEST_ROOT/deploy-override" bash scripts/round.sh status "$PROTECT_ROUND") > "$TEST_ROOT/deploy-refusal.out" 2>&1
    PROTECT_STATUS=$?
    set -e
  else
    set +e
    (cd "$T" && AYC_WT_DIR="$bad_wt" bash scripts/round.sh status "$PROTECT_ROUND") > "$TEST_ROOT/deploy-refusal.out" 2>&1
    PROTECT_STATUS=$?
    set -e
  fi
  [ "$PROTECT_STATUS" -eq 1 ] || fail 'round.sh did not refuse a worktree directory inside a protected deploy root'
  grep -Fq 'protected deploy directory' "$TEST_ROOT/deploy-refusal.out" || fail 'deploy refusal did not identify the protected root'
  [ "$PROTECTED_BEFORE" = "$(protected_inventory)" ] || fail 'deploy refusal changed a protected deploy directory'
done
[ ! -e "$T/.runs/$PROTECT_ROUND" ] && [ ! -e "$T/docs/handoff/rounds/$PROTECT_ROUND" ] || fail 'deploy refusal created round outputs'
set +e
(cd "$T" && AYC_DEPLOY_DIR="$TEST_ROOT/missing-deploy" bash scripts/round.sh status "$PROTECT_ROUND") > "$TEST_ROOT/missing-deploy-refusal.out" 2>&1
MISSING_DEPLOY_STATUS=$?
set -e
[ "$MISSING_DEPLOY_STATUS" -eq 1 ] && grep -Fq 'AYC_DEPLOY_DIR does not exist' "$TEST_ROOT/missing-deploy-refusal.out" || fail 'round.sh did not reject a missing deploy override'
[ "$PROTECTED_BEFORE" = "$(protected_inventory)" ] || fail 'missing deploy override changed protected output'
pass 'exact, case-variant, and override deploy roots refuse round actions without touching deploy outputs'
set +e
(cd "$T" && HOME="$TEST_ROOT/home-without-deploy" AYC_OWNER_HOME="$OWNER_HOME" AYC_WT_DIR="$OWNER_HOME/Projects/ayc-deploy/worktrees" env -u AYC_DEPLOY_DIR bash scripts/round.sh status "$PROTECT_ROUND") > "$TEST_ROOT/owner-deploy-refusal.out" 2>&1
OWNER_DEPLOY_STATUS=$?
set -e
[ "$OWNER_DEPLOY_STATUS" -eq 1 ] || fail 'round.sh did not protect the owner-home deploy root when HOME differed'
grep -Fq 'protected deploy directory' "$TEST_ROOT/owner-deploy-refusal.out" || fail 'owner-home deploy refusal was unclear'
[ -f "$OWNER_HOME/Projects/ayc-deploy/apps/web/.next/keep" ] || fail 'owner-home deploy output was changed'
pass 'round protects the owner-home deploy when HOME points elsewhere and no override is set'

DEFAULT_PROTECT_ROUND='2026-10-10-default-protect'
DEFAULT_DEPLOY_BEFORE="$(find "$HOME_FIXTURE/Projects/ayc-deploy" -print | sort)"
set +e
(cd "$T" && HOME="$HOME_FIXTURE" AYC_WT_DIR="$HOME_FIXTURE/Projects/ayc-deploy/worktrees" env -u AYC_DEPLOY_DIR -u AYC_OWNER_HOME bash scripts/round.sh status "$DEFAULT_PROTECT_ROUND") > "$TEST_ROOT/default-deploy-refusal.out" 2>&1
DEFAULT_DEPLOY_STATUS=$?
set -e
[ "$DEFAULT_DEPLOY_STATUS" -eq 1 ] || fail 'default HOME deploy protection did not refuse the worktree directory'
grep -Fq 'protected deploy directory' "$TEST_ROOT/default-deploy-refusal.out" || fail 'default HOME deploy refusal was unclear'
[ "$DEFAULT_DEPLOY_BEFORE" = "$(find "$HOME_FIXTURE/Projects/ayc-deploy" -print | sort)" ] || fail 'default HOME deploy refusal changed deploy output'
[ ! -e "$T/.runs/$DEFAULT_PROTECT_ROUND" ] && [ ! -e "$T/docs/handoff/rounds/$DEFAULT_PROTECT_ROUND" ] || fail 'default deploy refusal created round files'
cp "$T/scripts/lib.sh" "$TEST_ROOT/lib.roots.sh"
/usr/bin/python3 - "$T/scripts/lib.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
source = source.replace('candidates[${#candidates[@]}]="${HOME:-}/Projects/ayc-deploy"', ': # mutant removes HOME deploy candidate', 1)
open(path, "w", encoding="utf-8").write(source)
PY
set +e
(cd "$T" && HOME="$HOME_FIXTURE" AYC_WT_DIR="$HOME_FIXTURE/Projects/ayc-deploy/worktrees" env -u AYC_DEPLOY_DIR -u AYC_OWNER_HOME bash scripts/round.sh status "$DEFAULT_PROTECT_ROUND") > "$TEST_ROOT/default-deploy-mutant.out" 2>&1
DEFAULT_MUTANT_STATUS=$?
set -e
mv "$TEST_ROOT/lib.roots.sh" "$T/scripts/lib.sh"
[ "$DEFAULT_MUTANT_STATUS" -ne 1 ] || fail 'default deploy test did not catch a mutant removing the HOME deploy root'
pass 'default HOME deploy protection refuses creation, and its mutant is caught'

MERGED_ROUND='2026-10-10-merged'
(cd "$T" && bash scripts/round.sh open "$MERGED_ROUND") > "$TEST_ROOT/merged-open.out"
git -C "$T" tag main main
set +e
(cd "$T" && bash scripts/round.sh worker "$MERGED_ROUND" ambiguous --content --base main -- true) > "$TEST_ROOT/round-ambiguous-base.out" 2>&1
ROUND_AMBIGUOUS_STATUS=$?
set -e
git -C "$T" tag -d main >/dev/null
[ "$ROUND_AMBIGUOUS_STATUS" -eq 1 ] && grep -Fq 'ambiguous base: main' "$TEST_ROOT/round-ambiguous-base.out" || fail 'round worker accepted an ambiguous branch/tag base'
[ ! -e "$WT_DIR/$MERGED_ROUND-ambiguous" ] || fail 'ambiguous round base created a worktree'
pass 'round worker refuses a tag and branch with the same base name'
(cd "$T" && bash scripts/round.sh worker "$MERGED_ROUND" foo --content -- sh -c 'printf merged > merged.txt; git add merged.txt; git commit -m merged >/dev/null') > "$TEST_ROOT/merged-worker.out"
if (cd "$T" && bash scripts/round.sh open "$MERGED_ROUND") > "$TEST_ROOT/duplicate-open.out" 2>&1; then fail 'open accepted an existing round with a worktree'; fi
grep -Fq 'round already has worktrees' "$TEST_ROOT/duplicate-open.out" || fail 'duplicate open did not report the existing round worktree'
git -C "$T" merge --no-ff "$MERGED_ROUND/foo" -m 'merge worker' >/dev/null
BASE_COMMIT="$(git -C "$T" rev-parse main)"
(cd "$T" && bash scripts/round.sh close "$MERGED_ROUND") > "$TEST_ROOT/merged-close.out"
[ ! -e "$WT_DIR/$MERGED_ROUND-foo" ] || fail 'close retained the only clean, merged worker worktree'
set +e
(cd "$T" && AYC_BUDGET_REAL_GB=0.000001 bash scripts/round.sh close "$MERGED_ROUND") > "$TEST_ROOT/close-budget.out" 2>&1
CLOSE_BUDGET_STATUS=$?
set -e
[ "$CLOSE_BUDGET_STATUS" -eq 2 ] && grep -Fq 'BLOCK: real usage' "$TEST_ROOT/close-budget.out" || fail 'close did not return 2 and print the guard block'
cp "$T/scripts/footprint-guard.sh" "$TEST_ROOT/footprint-guard.original.sh"
cat > "$T/scripts/footprint-guard.sh" <<'GUARD_FAIL'
#!/bin/bash
printf 'GUARD FAILURE DETAIL\n'
exit 1
GUARD_FAIL
set +e
(cd "$T" && bash scripts/round.sh close "$MERGED_ROUND") > "$TEST_ROOT/close-guard-error.out" 2>&1
CLOSE_GUARD_ERROR_STATUS=$?
set -e
cp "$TEST_ROOT/footprint-guard.original.sh" "$T/scripts/footprint-guard.sh"
[ "$CLOSE_GUARD_ERROR_STATUS" -eq 1 ] || fail 'close did not fail clearly when footprint guard failed'
grep -Fq 'footprint guard failed during close (exit 1)' "$TEST_ROOT/close-guard-error.out" || fail 'close guard failure message was unclear'
grep -Fq 'GUARD FAILURE DETAIL' "$TEST_ROOT/close-guard-error.out" || fail 'close did not print the captured guard failure tail'
if (cd "$T" && bash scripts/round.sh worker "$MERGED_ROUND" after-close --content -- true) > "$TEST_ROOT/closed-worker.out" 2>&1; then fail 'worker was allowed after close'; fi
grep -Fq 'run open again' "$TEST_ROOT/closed-worker.out" || fail 'closed-round refusal did not direct the orchestrator to open again'
printf 'malformed close marker\n' > "$T/.runs/$MERGED_ROUND/close.json"
if (cd "$T" && bash scripts/round.sh worker "$MERGED_ROUND" malformed-marker --content -- true) > "$TEST_ROOT/malformed-close.out" 2>&1; then fail 'worker was allowed with a malformed close marker'; fi
grep -Fq 'run open again' "$TEST_ROOT/malformed-close.out" || fail 'malformed close marker refusal did not direct open'
(cd "$T" && bash scripts/round.sh open "$MERGED_ROUND") > "$TEST_ROOT/merged-refresh.out"
[ ! -e "$T/.runs/$MERGED_ROUND/close.json" ] || fail 'reopening did not remove stale close.json'
cp "$T/scripts/wt-prune.sh" "$TEST_ROOT/wt-prune.original.sh"
cat > "$T/scripts/wt-prune.sh" <<'PRUNE_FAIL'
#!/bin/bash
printf 'fixture wt-prune failure detail\n'
exit 5
PRUNE_FAIL
set +e
(cd "$T" && bash scripts/round.sh close "$MERGED_ROUND") > "$TEST_ROOT/close-prune-error.out" 2>&1
CLOSE_PRUNE_STATUS=$?
set -e
cp "$TEST_ROOT/wt-prune.original.sh" "$T/scripts/wt-prune.sh"
[ "$CLOSE_PRUNE_STATUS" -eq 1 ] || fail 'close did not fail when wt-prune failed'
grep -Fq 'fixture wt-prune failure detail' "$TEST_ROOT/close-prune-error.out" || fail 'close did not print captured wt-prune output'
pass 'close prunes merged worktrees, prioritizes retained and budget exit codes, and reports guard failures clearly'

set +e
(cd "$T" && bash scripts/round.sh close 2026-10-10-never-opened) > "$TEST_ROOT/never-opened.out" 2>&1
NEVER_OPENED_STATUS=$?
set -e
[ "$NEVER_OPENED_STATUS" -eq 1 ] || fail 'close accepted a round with no round.json'
grep -Fq 'round was never opened' "$TEST_ROOT/never-opened.out" || fail 'never-opened refusal message was missing'
set +e
(cd "$T" && AYC_WT_DIR=/ bash scripts/round.sh status 2026-10-10-never-opened) > "$TEST_ROOT/root-wt-dir.out" 2>&1
ROOT_WT_STATUS=$?
set -e
[ "$ROOT_WT_STATUS" -eq 1 ] || fail 'round.sh accepted AYC_WT_DIR=/'
pass 'close refuses unopened rounds and round.sh refuses a root worktree directory'

STALE_ROUND='2026-10-10-stale-round'
(cd "$T" && bash scripts/round.sh open "$STALE_ROUND") > "$TEST_ROOT/stale-open.out"
STALE_WT="$WT_DIR/$STALE_ROUND-missing"
(cd "$T" && git worktree add -b "$STALE_ROUND/missing" "$STALE_WT" main >/dev/null)
rm -rf "$STALE_WT"
(cd "$T" && bash scripts/round.sh close "$STALE_ROUND") > "$TEST_ROOT/stale-close.out"
[ ! -e "$STALE_WT" ] && ! git -C "$T" worktree list --porcelain | grep -Fqx "worktree $STALE_WT" || fail 'close did not prune stale round worktree metadata'
(cd "$T" && bash scripts/round.sh open "$STALE_ROUND") > "$TEST_ROOT/stale-reopen.out"
pass 'close prunes an in-scope missing worktree record and open succeeds afterwards'

ROUND='2026-10-10-r18'
LEFTOVER="$WT_DIR/pre-existing"
git -C "$T" worktree add --detach "$LEFTOVER" main >/dev/null
set +e
(cd "$T" && bash scripts/round.sh open "$ROUND") > "$TEST_ROOT/open-leftover.out" 2>&1
LEFTOVER_STATUS=$?
set -e
[ "$LEFTOVER_STATUS" -eq 3 ] || fail 'open should refuse leftover worktree with exit 3'
[ ! -e "$T/.runs/$ROUND" ] && [ ! -e "$T/docs/handoff/rounds/$ROUND" ] || fail 'leftover refusal created round output'
git -C "$T" worktree remove "$LEFTOVER"
export AYC_BUDGET_REAL_GB=0.000001
set +e
(cd "$T" && bash scripts/round.sh open "$ROUND") > "$TEST_ROOT/open-budget.out" 2>&1
BUDGET_STATUS=$?
set -e
[ "$BUDGET_STATUS" -eq 2 ] || fail 'open should refuse over-budget checkout with exit 2'
[ ! -e "$T/.runs/$ROUND" ] && [ ! -e "$T/docs/handoff/rounds/$ROUND" ] || fail 'budget refusal created round output'
pass 'open refuses leftovers and over-budget state without creating round files'

export AYC_BUDGET_REAL_GB=8
(cd "$T" && bash scripts/round.sh open "$ROUND") > "$TEST_ROOT/open.out"
[ -f "$T/.runs/$ROUND/round.json" ] || fail 'open did not write round.json'
/usr/bin/python3 - "$T/.runs/$ROUND/round.json" "$BASE_COMMIT" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as stream: value = json.load(stream)
assert value["base_commit"] == sys.argv[2]
assert set(value["measurement"]) == {"real_bytes", "shown_bytes", "free_bytes"}
PY
pass 'open records the main base commit and post-guard measurement'

REPLACE_ROUND='2026-10-10-replace-close'
(cd "$T" && bash scripts/round.sh open "$REPLACE_ROUND") > "$TEST_ROOT/replace-close-open.out" || fail 'replace-ref close fixture round did not open'
REPLACE_WT="$WT_DIR/$REPLACE_ROUND-worker"
(cd "$T" && git worktree add -b "$REPLACE_ROUND/worker" "$REPLACE_WT" main >/dev/null)
mkdir -p "$REPLACE_WT/apps/web/.next"
printf 'keep until close is allowed\n' > "$REPLACE_WT/apps/web/.next/keep"
git -C "$T" commit --allow-empty -m 'replacement commit' >/dev/null
REPLACEMENT_COMMIT="$(git -C "$T" rev-parse HEAD)"
git -C "$T" replace "$BASE_COMMIT" "$REPLACEMENT_COMMIT"
set +e
(cd "$T" && bash scripts/round.sh close "$REPLACE_ROUND") > "$TEST_ROOT/replace-close.out" 2>&1
REPLACE_CLOSE_STATUS=$?
set -e
git -C "$T" replace -d "$BASE_COMMIT" >/dev/null
[ "$REPLACE_CLOSE_STATUS" -eq 1 ] || fail 'round close did not refuse a planted replace ref'
grep -Fq 'refusing replace refs or grafts' "$TEST_ROOT/replace-close.out" || fail 'round close replace-ref refusal was unclear'
(grep -Fq 'wt-prune failed during close' "$TEST_ROOT/replace-close.out") && fail 'round close reached wt-prune instead of refusing replace refs first'
[ -f "$REPLACE_WT/apps/web/.next/keep" ] || fail 'refused close cleaned .next before rejecting replace refs'
(cd "$T" && bash scripts/round.sh close "$REPLACE_ROUND") > "$TEST_ROOT/replace-close-clean.out" || fail 'close failed after removing the planted replace ref'
[ ! -e "$REPLACE_WT" ] || fail 'successful close did not prune the replace-ref fixture worktree'
pass 'round close refuses replace refs before cleaning or pruning worktrees'

CASE_CLOSE_ROUND='2026-10-10-case-close'
(cd "$T" && bash scripts/round.sh open "$CASE_CLOSE_ROUND") > "$TEST_ROOT/case-close-open.out"
CASE_WT_DIR="$(printf '%s' "$WT_DIR" | tr '[:upper:]' '[:lower:]')"
CASE_CLOSE_WT="$CASE_WT_DIR/$CASE_CLOSE_ROUND-in-use"
(cd "$T" && git worktree add -b "$CASE_CLOSE_ROUND/in-use" "$CASE_CLOSE_WT" main >/dev/null)
printf 'case close fixture\n' > "$CASE_CLOSE_WT/case-close.txt"
git -C "$CASE_CLOSE_WT" add case-close.txt
git -C "$CASE_CLOSE_WT" commit -m 'case close fixture' >/dev/null
mkdir -p "$CASE_CLOSE_WT/apps/web/.next"
printf retained > "$CASE_CLOSE_WT/apps/web/.next/keep"
(cd "$CASE_CLOSE_WT" && exec sleep 300) &
SLEEP_PID=$!
sleep 1
CASE_CLOSE_PHYSICAL="$(cd -P "$CASE_CLOSE_WT" && /bin/pwd -P)"
[ "$CASE_CLOSE_PHYSICAL" != "$CASE_CLOSE_WT" ] || fail 'case-close fixture did not produce different Git and on-disk spellings'
CASE_LSOF_BIN="$TEST_ROOT/case-lsof-bin"
mkdir -p "$CASE_LSOF_BIN"
cat > "$CASE_LSOF_BIN/lsof" <<'LSOF_CASE'
#!/bin/sh
printf 'p12345\nn%s\n' "$AYC_CASE_CWD"
LSOF_CASE
chmod +x "$CASE_LSOF_BIN/lsof"
if ! AYC_CASE_CWD="$CASE_CLOSE_PHYSICAL" PATH="$CASE_LSOF_BIN:$PATH" /bin/bash -c '. "$1"; cwd_in_use "$2" "$3"' _ "$T/scripts/lib.sh" "$CASE_CLOSE_WT" "$(printf 'p12345\nn%s\n' "$CASE_CLOSE_PHYSICAL")"; then
  fail 'cwd_in_use did not canonicalize the captured case-variant lsof fixture'
fi
cp "$T/scripts/lib.sh" "$TEST_ROOT/case-close-lib.good.sh"
/usr/bin/python3 - "$T/scripts/lib.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
source = source.replace('target="$(canonical_dir "$target" 2>/dev/null)" || return 0', 'target="$target"', 1)
open(path, "w", encoding="utf-8").write(source)
PY
set +e
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" AYC_CASE_CWD="$CASE_CLOSE_PHYSICAL" PATH="$CASE_LSOF_BIN:$PATH" bash scripts/round.sh close "$CASE_CLOSE_ROUND") > "$TEST_ROOT/case-close-mutant-a.out" 2>&1
CASE_CLOSE_MUTANT_A_STATUS=$?
set -e
mv "$TEST_ROOT/case-close-lib.good.sh" "$T/scripts/lib.sh"
[ "$CASE_CLOSE_MUTANT_A_STATUS" -eq 4 ] || fail 'case-variant round mutant (a) did not leave its unmerged worktree'
if grep -Fq "keep $CASE_CLOSE_WT: in use" "$TEST_ROOT/case-close-mutant-a.out"; then fail 'round close did not detect raw-path mutant (a)'; fi
[ ! -e "$CASE_CLOSE_WT/apps/web/.next" ] || fail 'raw-path mutant (a) unexpectedly recognized the in-use worktree'
mkdir -p "$CASE_CLOSE_WT/apps/web/.next"
printf retained > "$CASE_CLOSE_WT/apps/web/.next/keep"

cp "$T/scripts/wt-prune.sh" "$TEST_ROOT/case-close-prune.good.sh"
/usr/bin/python3 - "$T/scripts/wt-prune.sh" <<'PY'
import sys
path = sys.argv[1]
source = open(path, encoding="utf-8").read()
source = source.replace('if cwd_in_use "$path"; then', '''if lsof -d cwd -Fn 2>/dev/null | grep -Fqx "n$path"; then''')
open(path, "w", encoding="utf-8").write(source)
PY
set +e
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" AYC_CASE_CWD="$CASE_CLOSE_PHYSICAL" PATH="$CASE_LSOF_BIN:$PATH" bash scripts/round.sh close "$CASE_CLOSE_ROUND") > "$TEST_ROOT/case-close-mutant-b.out" 2>&1
CASE_CLOSE_MUTANT_B_STATUS=$?
set -e
mv "$TEST_ROOT/case-close-prune.good.sh" "$T/scripts/wt-prune.sh"
[ "$CASE_CLOSE_MUTANT_B_STATUS" -eq 4 ] || fail 'case-variant round mutant (b) did not leave its unmerged worktree'
if grep -Fq "keep $CASE_CLOSE_WT: in use" "$TEST_ROOT/case-close-mutant-b.out"; then fail 'round close did not detect exact-case wt-prune mutant (b)'; fi
[ -f "$CASE_CLOSE_WT/apps/web/.next/keep" ] || fail 'exact-case wt-prune mutant (b) removed the busy worktree output'

set +e
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" AYC_CASE_CWD="$CASE_CLOSE_PHYSICAL" PATH="$CASE_LSOF_BIN:$PATH" bash scripts/round.sh close "$CASE_CLOSE_ROUND") > "$TEST_ROOT/case-close.out" 2>&1
CASE_CLOSE_STATUS=$?
set -e
[ "$CASE_CLOSE_STATUS" -eq 4 ] || fail 'case-variant in-use round close did not keep the worktree'
grep -Fq "keep $CASE_CLOSE_WT: in use" "$TEST_ROOT/case-close.out" || { cat "$TEST_ROOT/case-close.out" >&2; fail 'round close case-variant in-use reason was missing'; }
[ -f "$CASE_CLOSE_WT/apps/web/.next/keep" ] && [ -d "$CASE_CLOSE_WT" ] || fail 'round close removed case-variant in-use worktree output'
kill "$SLEEP_PID" >/dev/null 2>&1 || true
wait "$SLEEP_PID" 2>/dev/null || true
SLEEP_PID=''
git -C "$T" merge --no-ff "$CASE_CLOSE_ROUND/in-use" -m 'integrate case close fixture' >/dev/null
(cd "$T" && bash scripts/round.sh close "$CASE_CLOSE_ROUND") > "$TEST_ROOT/case-close-again.out"
pass 'round close case-variant assertion catches both raw-path and exact-case mutants'

WARN_LSOF_BIN="$TEST_ROOT/warning-lsof-bin"
mkdir -p "$WARN_LSOF_BIN"
cat > "$WARN_LSOF_BIN/lsof" <<'LSOF_FAIL'
#!/bin/sh
exit 1
LSOF_FAIL
chmod +x "$WARN_LSOF_BIN/lsof"
WARN_ROUND='2026-10-10-warning-lsof'
(cd "$T" && PATH="$WARN_LSOF_BIN:$PATH" bash scripts/round.sh open "$WARN_ROUND") > "$TEST_ROOT/warning-open.out" 2>&1 || fail 'open with a failing lsof shim failed to parse guard JSON'
grep -Fq 'lsof failed; treating every candidate as in use' "$TEST_ROOT/warning-open.out" || fail 'open did not print the guard warning from stderr'
[ -f "$T/.runs/$WARN_ROUND/round.json" ] || fail 'open with lsof warning did not create round.json'
(cd "$T" && PATH="$WARN_LSOF_BIN:$PATH" bash scripts/round.sh close "$WARN_ROUND") > "$TEST_ROOT/warning-close.out" 2>&1 || fail 'close with a failing lsof shim failed to parse guard JSON'
grep -Fq 'lsof failed; treating every candidate as in use' "$TEST_ROOT/warning-close.out" || fail 'close did not print the guard warning from stderr'
[ -f "$T/.runs/$WARN_ROUND/close.json" ] || fail 'close with lsof warning did not create close.json'
pass 'open and close keep guard JSON parseable while printing failing-lsof warnings'

LIVE_NAME='live-group'
LIVE_WT="$WT_DIR/$ROUND-$LIVE_NAME"
(cd "$T" && exec bash scripts/round.sh worker "$ROUND" "$LIVE_NAME" --content -- sh -c 'mkdir -p apps/web/.next; sleep 60') > "$TEST_ROOT/live-worker.out" 2>&1 &
ROUND_PID=$!
for _ in $(seq 1 100); do [ -s "$T/.runs/$ROUND/$LIVE_NAME.pgid" ] && [ -d "$LIVE_WT/apps/web/.next" ] && break; sleep 0.1; done
[ -s "$T/.runs/$ROUND/$LIVE_NAME.pgid" ] || fail 'live worker did not record its process group'
WORKER_PGID="$(cat "$T/.runs/$ROUND/$LIVE_NAME.pgid")"
(cd "$T" && bash scripts/round.sh status "$ROUND") > "$TEST_ROOT/live-status.out"
grep -Fq "worker $LIVE_NAME still running (pgid $WORKER_PGID)" "$TEST_ROOT/live-status.out" || fail 'status did not report the live worker group'
CASE_WT_DIR="$(printf '%s' "$WT_DIR" | tr '[:upper:]' '[:lower:]')"
set +e
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/live-close.out" 2>&1
LIVE_CLOSE_STATUS=$?
set -e
[ "$LIVE_CLOSE_STATUS" -eq 4 ] || fail 'close did not refuse to prune the live worker group'
grep -Fq "worker $LIVE_NAME still running (pgid $WORKER_PGID)" "$TEST_ROOT/live-close.out" || fail 'close did not name the live worker group'
[ -d "$LIVE_WT/apps/web/.next" ] && [ -d "$LIVE_WT" ] || fail 'close removed a live worker worktree or its .next output'
kill -TERM -- -"$WORKER_PGID" >/dev/null 2>&1 || true
set +e
wait "$ROUND_PID"
LIVE_WORKER_STATUS=$?
set -e
ROUND_PID=''
WORKER_PGID=''
[ "$LIVE_WORKER_STATUS" -eq 143 ] || fail 'live worker command did not finish after its group was stopped'
(cd "$T" && bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/live-close-again.out" 2>&1 || fail 'close failed after the live worker group exited'
[ ! -e "$LIVE_WT" ] || fail 'close did not prune the now-idle live worker worktree'
(cd "$T" && bash scripts/round.sh open "$ROUND") > "$TEST_ROOT/reopen-after-live.out"
pass 'status and close detect live worker groups, preserve them, and prune after the group exits'

CONTENT_CHECK_FILE="$TEST_ROOT/content-check.env"
export CONTENT_CHECK_FILE
(cd "$T" && bash scripts/round.sh worker "$ROUND" content-one --content -- sh -c 'mkdir -p apps/web/.next && printf x > apps/web/.next/f && printf done > "$AYC_WORKER_OUT" && printf "%s" "$AYC_CONTENT_CHECK" > "$CONTENT_CHECK_FILE" && sh -c "$AYC_CONTENT_CHECK" && test -z "$(ls -A node_modules 2>/dev/null)"') > "$TEST_ROOT/content.out"
CONTENT_WT="$WT_DIR/$ROUND-content-one"
[ ! -d "$CONTENT_WT/node_modules" ] || fail 'content worker has node_modules'
[ ! -e "$CONTENT_WT/apps/web/.next" ] || fail 'content worker did not remove .next'
[ "$(cat "$T/docs/handoff/rounds/$ROUND/content-one.md")" = done ] || fail 'content worker output missing'
[ -f "$T/.runs/$ROUND/content-one.log" ] && [ -f "$T/.runs/$ROUND/content-one.status" ] || fail 'content worker log or status missing'
grep -Fq -- '--import' "$CONTENT_CHECK_FILE" && grep -Fq 'tsx/dist/esm/index.mjs' "$CONTENT_CHECK_FILE" && grep -Fq -- '--root' "$CONTENT_CHECK_FILE" && grep -Fq "$CONTENT_WT" "$CONTENT_CHECK_FILE" || fail 'content check command lacks loader, root option, or worktree path'
grep -Fq -- '--import' "$NODE_CALLS" && grep -Fq 'tsx/dist/esm/index.mjs' "$NODE_CALLS" && grep -Fq -- "--root $CONTENT_WT/packages/content" "$NODE_CALLS" || fail 'executed content check did not pass the loader and worktree root to node'
[ ! -e "$PNPM_CALLS" ] || fail 'pnpm shim ran for content worker'
[ ! -e "$T/.runs/$ROUND/content-one.pgid" ] || fail 'finalized worker kept its process group file'
printf '1\n' > "$T/.runs/$ROUND/content-one.pgid"
(cd "$T" && bash scripts/round.sh status "$ROUND") > "$TEST_ROOT/pgid-status.out"
if grep -Fq 'worker content-one still running' "$TEST_ROOT/pgid-status.out"; then fail 'status treated a stale pgid file with a status file as live'; fi
rm -f "$T/.runs/$ROUND/content-one.pgid"
set +e
(cd "$T" && bash scripts/round.sh worker "$ROUND" content-one --content -- true) > "$TEST_ROOT/reused-worker.out" 2>&1
REUSED_STATUS=$?
set -e
[ "$REUSED_STATUS" -eq 1 ] && grep -Fq 'worker name already used: content-one' "$TEST_ROOT/reused-worker.out" || fail 'worker name reuse was not refused from its status/pgid record'
pass 'content worker uses the loader command with --import and --root, without node_modules or pnpm'

/usr/bin/python3 - "$T" "$ROUND" "$TEST_ROOT/read-worker.out" <<'PY'
import subprocess, sys
root, round_name, output_path = sys.argv[1:]
command = ["bash", "scripts/round.sh", "worker", round_name, "no-terminal-read", "--content", "--", "sh", "-c", "read x"]
with open(output_path, "w", encoding="utf-8") as output:
    result = subprocess.run(command, cwd=root, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT, timeout=10)
if result.returncode != 1: raise SystemExit(f"expected prompt EOF exit 1, got {result.returncode}")
PY
pass 'worker stdin is detached from the terminal and a read command exits promptly'

(cd "$T" && bash scripts/round.sh worker "$ROUND" code-one --code -- sh -c 'printf code > "$AYC_WORKER_OUT"') > "$TEST_ROOT/code.out"
CODE_WT="$WT_DIR/$ROUND-code-one"
[ -f "$CODE_WT/node_modules/.pnpm-shim" ] || fail 'code worker pnpm shim did not create node_modules marker'
[ -f "$CODE_WT/apps/web/node_modules/.bin/x" ] || fail 'code worker pnpm shim did not create apps/web node_modules output'
[ -f "$CODE_WT/packages/db/dist/x" ] || fail 'code worker pnpm shim did not create packages/db dist output'
[ "$(cat "$PNPM_CALLS")" = 'install --frozen-lockfile --offline' ] || fail 'code worker pnpm arguments were incorrect'
pass 'code worker installs offline through pnpm shim before running the command'

set +e
(cd "$T" && bash scripts/round.sh worker "$ROUND" failing --content -- sh -c 'mkdir -p apps/web/.next; exit 7') > "$TEST_ROOT/failing.out" 2>&1
FAIL_STATUS=$?
set -e
FAIL_WT="$WT_DIR/$ROUND-failing"
[ "$FAIL_STATUS" -eq 7 ] || fail "failing worker returned $FAIL_STATUS instead of 7"
[ ! -e "$FAIL_WT/apps/web/.next" ] || fail 'failing worker did not remove .next'
grep -Fq 'status 7' "$T/docs/handoff/rounds/$ROUND/failing.md" || fail 'failing worker output did not record status 7'
grep -Fq 'exit_status=7' "$T/.runs/$ROUND/failing.status" || fail 'status file did not record exit 7'
pass 'failing worker preserves exit status and writes fallback output and status'

set +e
(cd "$T" && bash scripts/round.sh worker "$ROUND" symlinked-web --content -- sh -c 'rm -rf apps/web && ln -s "$AYC_DEPLOY_DIR/apps/web" apps/web') > "$TEST_ROOT/symlink-worker.out" 2>&1
SYMLINK_STATUS=$?
set -e
[ "$SYMLINK_STATUS" -eq 0 ] || fail 'symlink worker command failed'
grep -Fq "kept $WT_DIR/$ROUND-symlinked-web/apps/web/.next: symlinked path" "$TEST_ROOT/symlink-worker.out" || fail 'worker cleanup did not report the symlinked path'
[ -f "$DEPLOY/apps/web/.next/keep" ] || fail 'worker cleanup followed the apps/web symlink into deploy'
pass 'worker cleanup skips a symlinked apps/web path and preserves deploy output'

SELF_TARGET="$WT_DIR/other-symlink-target"
SELF_MOVED="$WT_DIR/$ROUND-self-symlink-moved"
git -C "$T" worktree add -b other/symlink-target "$SELF_TARGET" main >/dev/null
printf target > "$SELF_TARGET/target.txt"
git -C "$SELF_TARGET" add target.txt
git -C "$SELF_TARGET" commit -m target >/dev/null
mkdir -p "$SELF_TARGET/apps/web/.next"
printf target > "$SELF_TARGET/apps/web/.next/keep"
export AYC_SELF_TARGET="$SELF_TARGET" AYC_SELF_MOVED="$SELF_MOVED"
set +e
(cd "$T" && bash scripts/round.sh worker "$ROUND" symlinked-worktree --content -- sh -c 'printf source > source.txt; git add source.txt; git commit -m source >/dev/null; mv "$AYC_WORKTREE" "$AYC_SELF_MOVED"; ln -s "$AYC_SELF_TARGET" "$AYC_WORKTREE"') > "$TEST_ROOT/symlink-worktree.out" 2>&1
SELF_SYMLINK_STATUS=$?
set -e
[ "$SELF_SYMLINK_STATUS" -eq 0 ] || fail 'worktree symlink command failed'
grep -Fq "kept $WT_DIR/$ROUND-symlinked-worktree/apps/web/.next: symlinked path" "$TEST_ROOT/symlink-worktree.out" || fail 'worker finalize did not report a symlinked worktree path'
[ -f "$SELF_TARGET/apps/web/.next/keep" ] || fail 'worker finalize followed a worktree symlink into its target'
pass 'worker finalize preserves .next when the worktree root is replaced by a symlink'

SIG_WT="$WT_DIR/$ROUND-sigkill"
SLEEP_PID_FILE="$TEST_ROOT/sleep.pid"
export SLEEP_PID_FILE
(cd "$T" && exec bash scripts/round.sh worker "$ROUND" sigkill --content -- sh -c 'mkdir -p apps/web/.next; sleep 60 & echo $! > "$SLEEP_PID_FILE"; wait') > "$TEST_ROOT/sigkill.out" 2>&1 &
ROUND_PID=$!
for _ in $(seq 1 100); do [ -d "$SIG_WT/apps/web/.next" ] && [ -s "$SLEEP_PID_FILE" ] && break; sleep 0.1; done
[ -d "$SIG_WT/apps/web/.next" ] || { cat "$TEST_ROOT/sigkill.out" >&2; fail 'SIGKILL worker did not create .next'; }
[ -s "$SLEEP_PID_FILE" ] || { cat "$TEST_ROOT/sigkill.out" >&2; fail 'SIGKILL worker did not start its sleep process'; }
SLEEP_PID="$(cat "$SLEEP_PID_FILE")"
kill -9 "$ROUND_PID" >/dev/null 2>&1 || true
wait "$ROUND_PID" 2>/dev/null || true
ROUND_PID=''
if [ -n "$SLEEP_PID" ]; then kill -9 "$SLEEP_PID" >/dev/null 2>&1 || true; fi
SLEEP_PID=''
rm -f "$SLEEP_PID_FILE"
SLEEP_PID_FILE=''
[ -e "$SIG_WT/apps/web/.next" ] || fail 'SIGKILL unexpectedly ran worker cleanup'
pass 'SIGKILL skips worker cleanup and leaves .next for close'

run_signal_worker() {
  signal_name="$1"
  worker_name="$2"
  expected_exit="$3"
  SIGNAL_SLEEP_FILE="$TEST_ROOT/$worker_name.sleep.pid"
  SIGNAL_SCRIPT_FILE="$TEST_ROOT/$worker_name.script.pid"
  SLEEP_PID_FILE="$SIGNAL_SLEEP_FILE"
  ROUND_PID_FILE="$SIGNAL_SCRIPT_FILE"
  export SLEEP_PID_FILE="$SIGNAL_SLEEP_FILE"
  /usr/bin/python3 - "$T" "$ROUND" "$worker_name" "$signal_name" "$SIGNAL_SCRIPT_FILE" "$SIGNAL_SLEEP_FILE" "$TEST_ROOT/$worker_name.signal.out" <<'PY'
import os, signal, subprocess, sys, time
root, round_name, worker, signal_name, script_pid_file, sleep_pid_file, output_file = sys.argv[1:]
command = ["bash", "scripts/round.sh", "worker", round_name, worker, "--content", "--", "sh", "-c",
           'mkdir -p apps/web/.next; sleep 60 & echo $! > "$SLEEP_PID_FILE"; wait']
with open(output_file, "w", encoding="utf-8") as output:
    proc = subprocess.Popen(command, cwd=root, stdout=output, stderr=subprocess.STDOUT)
    with open(script_pid_file, "w", encoding="utf-8") as stream: stream.write(str(proc.pid))
    try:
        deadline = time.time() + 15
        while time.time() < deadline and not os.path.exists(sleep_pid_file): time.sleep(0.05)
        if not os.path.exists(sleep_pid_file): raise RuntimeError("worker sleep did not start")
        sleep_pid = int(open(sleep_pid_file, encoding="utf-8").read())
        worker_group = os.getpgid(sleep_pid)
        os.kill(proc.pid, getattr(signal, "SIG" + signal_name))
        status = proc.wait(timeout=15)
        expected_status = {"TERM": 143, "INT": 130, "HUP": 129}[signal_name]
        if status != expected_status: raise RuntimeError(f"unexpected round status {status}")
        for _ in range(40):
            try: os.kill(sleep_pid, 0)
            except ProcessLookupError: break
            time.sleep(0.05)
        else: raise RuntimeError("worker sleep process survived the signal")
        for _ in range(40):
            try: os.killpg(worker_group, 0)
            except ProcessLookupError: break
            time.sleep(0.05)
        else: raise RuntimeError("a process in the worker group survived the signal")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        if os.path.exists(sleep_pid_file):
            try: os.kill(int(open(sleep_pid_file, encoding="utf-8").read()), signal.SIGKILL)
            except ProcessLookupError: pass
PY
  [ -f "$T/.runs/$ROUND/$worker_name.status" ] || fail "$signal_name worker did not write status"
  grep -Fq "exit_status=$expected_exit" "$T/.runs/$ROUND/$worker_name.status" || fail "$signal_name status did not record $expected_exit"
  [ ! -e "$WT_DIR/$ROUND-$worker_name/apps/web/.next" ] || fail "$signal_name did not clean the worker .next directory"
  if grep -Eq 'Terminated(: 15)?' "$TEST_ROOT/$worker_name.signal.out"; then fail "$signal_name printed bash job-control termination noise"; fi
  rm -f "$SIGNAL_SLEEP_FILE" "$SIGNAL_SCRIPT_FILE"
  SLEEP_PID_FILE=''
  ROUND_PID_FILE=''
}
run_signal_worker TERM term-stop 143
pass 'TERM stops the worker process group, cleans .next, and records exit 143'
if [ "$SKIP_INT_TEST" -eq 0 ]; then
  run_signal_worker INT int-stop 130
  pass 'INT stops the worker process group, cleans .next, and records exit 130'
fi
run_signal_worker HUP hup-stop 129
pass 'HUP stops the worker process group, cleans .next, and records exit 129'

# Integration occurs in the main checkout fixture.
(cd "$T" && bash scripts/round.sh worker "$ROUND" integrated --content -- sh -c 'printf integrated > integrated.txt; git add integrated.txt; git commit -m integrated >/dev/null') > "$TEST_ROOT/integrated.out"
git -C "$T" merge --no-ff "$ROUND/integrated" -m 'integrate worker' >/dev/null

CONFLICT_WT="$WT_DIR/$ROUND-rebased"
(cd "$T" && bash scripts/round.sh worker "$ROUND" rebased --content -- sh -c 'printf worker > conflict.txt; git add conflict.txt; git commit -m worker-change >/dev/null') > "$TEST_ROOT/rebased.out"
printf main > "$T/conflict.txt"
git -C "$T" add conflict.txt
git -C "$T" commit -m main-conflict >/dev/null
UNMERGED_WT="$WT_DIR/$ROUND-unmerged"
(cd "$T" && bash scripts/round.sh worker "$ROUND" unmerged --content -- sh -c 'printf unmerged > unmerged.txt; git add unmerged.txt; git commit -m unmerged >/dev/null') > "$TEST_ROOT/unmerged.out"

CHERRY_COMMIT_FILE="$TEST_ROOT/cherry.commit"
export CHERRY_COMMIT_FILE
(cd "$T" && bash scripts/round.sh worker "$ROUND" cherry-picked --content -- sh -c 'printf "worker version\n" > cherry.txt; git add cherry.txt; git commit -m cherry-worker >/dev/null; git rev-parse HEAD > "$CHERRY_COMMIT_FILE"') > "$TEST_ROOT/cherry-worker.out"
CHERRY_COMMIT="$(cat "$CHERRY_COMMIT_FILE")"
git -C "$T" cherry-pick "$CHERRY_COMMIT" >/dev/null
printf 'amended main version\n' >> "$T/cherry.txt"
git -C "$T" add cherry.txt
git -C "$T" commit --amend -m 'amended cherry patch' >/dev/null

set +e
(cd "$T" && bash scripts/round.sh status "$ROUND") > "$TEST_ROOT/status.out" 2>&1
set -e
grep -Fq "worktree: $WT_DIR/$ROUND-unmerged" "$TEST_ROOT/status.out" || fail 'status omitted a round worktree'
grep -Fq 'worker status content-one:' "$TEST_ROOT/status.out" && grep -Fq 'exit_status=0' "$TEST_ROOT/status.out" || fail 'status omitted worker status summaries'
pass 'status lists branch-scoped round worktrees and worker status summaries'

set +e
(cd "$T" && AYC_BUDGET_REAL_GB=0.000001 bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/kept-and-blocked.out" 2>&1
KEPT_BLOCKED_STATUS=$?
set -e
[ "$KEPT_BLOCKED_STATUS" -eq 4 ] || fail 'kept worktrees did not take priority over the budget exit code'
grep -Fq 'BLOCK: real usage' "$TEST_ROOT/kept-and-blocked.out" || fail 'close omitted the budget block when worktrees remained'
pass 'kept worktrees plus a guard block return 4 and print the block'

set +e
(cd "$T" && bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/close.out" 2>&1
CLOSE_STATUS=$?
set -e
[ "$CLOSE_STATUS" -eq 4 ] || fail "close should return 4 for retained worktrees, got $CLOSE_STATUS"
[ ! -e "$WT_DIR/$ROUND-integrated" ] || fail 'close kept the merged worker worktree'
[ ! -e "$CODE_WT" ] || { cat "$TEST_ROOT/close.out" >&2; fail 'close did not prune the clean code worktree with workspace build outputs'; }
if ! grep -Fq "$CONFLICT_WT: commits not in base" "$TEST_ROOT/close.out"; then fail 'close did not name the rebased/conflicting branch reason'; fi
grep -Fq "$UNMERGED_WT: commits not in base" "$TEST_ROOT/close.out" || fail 'close did not name the unmerged branch reason'
grep -Fq "$WT_DIR/$ROUND-cherry-picked: commits not in base" "$TEST_ROOT/close.out" || fail 'close did not retain the non-equivalent cherry-pick'
[ ! -e "$SIG_WT/apps/web/.next" ] || fail 'close did not remove SIGKILL leftover .next'
[ -L "$WT_DIR/$ROUND-symlinked-web/apps/web" ] || fail 'close removed the symlinked apps/web entry'
[ -f "$SELF_TARGET/apps/web/.next/keep" ] || fail 'close followed a worktree-root symlink and removed its target .next'
[ -f "$DEPLOY/apps/web/.next/keep" ] || fail 'close followed the apps/web symlink into deploy'
pass 'close removes merged and SIGKILL leftovers while keeping rebased, cherry-picked, unmerged, and symlinked worktrees'

set +e
(cd "$T" && bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/close-again.out" 2>&1
CLOSE_AGAIN_STATUS=$?
set -e
[ "$CLOSE_AGAIN_STATUS" -eq 4 ] || fail 'repeated close did not report retained worktrees with exit 4'
grep -Fq "$CONFLICT_WT: commits not in base" "$TEST_ROOT/close-again.out" || fail 'repeated close changed retained reason'
pass 'close is repeatable and preserves the same retained-worktree reasons'

[ -f "$T/.runs/$ROUND/close.json" ] || fail 'close.json missing'
[ ! -e "$WT_DIR/$ROUND-integrated" ] || fail 'integrated worktree still exists after close'
[ -d "$CONFLICT_WT" ] && [ -d "$UNMERGED_WT" ] || fail 'close removed a retained worktree'
[ -f "$DEPLOY/apps/web/.next/keep" ] || fail 'close touched the fake deploy checkout'
for worker in content-one code-one failing sigkill integrated rebased unmerged; do [ -f "$T/.runs/$ROUND/$worker.log" ] || fail "worker log missing: $worker"; done
pass 'close records its report, keeps every log and retained branch, and leaves deploy output intact'

IN_USE_WT="$WT_DIR/$ROUND-in-use"
git -C "$T" worktree add -b "$ROUND/in-use" "$IN_USE_WT" main >/dev/null
mkdir -p "$IN_USE_WT/apps/web/.next"
printf keep > "$IN_USE_WT/apps/web/.next/keep"
(cd "$CASE_WT_DIR/$ROUND-in-use" && exec sleep 60) &
SLEEP_PID=$!
sleep 0.3
IN_USE_PHYSICAL="$(cd "$IN_USE_WT" >/dev/null 2>&1 && /bin/pwd -P)"
if ! lsof -d cwd -Fn 2>/dev/null | grep -F "n$IN_USE_PHYSICAL" >/dev/null; then fail 'lsof did not report the on-disk case for round in-use worker'; fi
set +e
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/in-use-close.out" 2>&1
IN_USE_CLOSE_STATUS=$?
set -e
[ "$IN_USE_CLOSE_STATUS" -eq 4 ] || fail 'close did not report the in-use worktree'
grep -Fq "$IN_USE_WT: in use" "$TEST_ROOT/in-use-close.out" || fail 'close did not report the in-use reason'
[ -f "$IN_USE_WT/apps/web/.next/keep" ] || fail 'close deleted .next while the worktree was in use'
kill -9 "$SLEEP_PID" >/dev/null 2>&1 || true
wait "$SLEEP_PID" 2>/dev/null || true
SLEEP_PID=''
(cd "$T" && AYC_WT_DIR="$CASE_WT_DIR" bash scripts/round.sh close "$ROUND") > "$TEST_ROOT/in-use-close-again.out" 2>&1 || [ "$?" -eq 4 ] || fail 'close after releasing the in-use worker failed'
[ ! -e "$IN_USE_WT" ] || fail 'close did not prune the now-idle clean worktree'
pass 'close keeps an in-use worktree and its .next, then prunes it after its process exits'

COLLISION_ROUND='2026-10-10-r1'
COLLISION_BRANCH='2026-10-10-r1-x/foo'
COLLISION_WT="$WT_DIR/2026-10-10-r1-x-foo"
mkdir -p "$T/.runs/$COLLISION_ROUND"
cp "$T/.runs/$ROUND/round.json" "$T/.runs/$COLLISION_ROUND/round.json"
git -C "$T" worktree add -b "$COLLISION_BRANCH" "$COLLISION_WT" main >/dev/null
mkdir -p "$COLLISION_WT/apps/web/.next"
printf keep > "$COLLISION_WT/apps/web/.next/keep"
printf collision > "$COLLISION_WT/collision.txt"
git -C "$COLLISION_WT" add collision.txt
git -C "$COLLISION_WT" commit -m collision >/dev/null
(cd "$T" && bash scripts/round.sh close "$COLLISION_ROUND") > "$TEST_ROOT/collision-close.out"
(cd "$T" && bash scripts/round.sh status "$COLLISION_ROUND") > "$TEST_ROOT/collision-status.out"
[ -d "$COLLISION_WT" ] || fail 'prefix-collision close removed the other round worktree'
[ -f "$COLLISION_WT/apps/web/.next/keep" ] || fail 'prefix-collision close deleted the other round .next output'
grep -Fq 'worktrees: none' "$TEST_ROOT/collision-status.out" || fail 'prefix-collision status listed the other round worktree'
if grep -Fq "kept $COLLISION_WT:" "$TEST_ROOT/collision-close.out"; then fail 'prefix-collision close listed the other round as kept'; fi
pass 'branch scoping leaves a longer-prefix round untouched and unlisted'

OUTSIDE_ROUND='2026-10-10-outside-wt'
OUTSIDE_ROUND_WT="$TEST_ROOT/outside-round-worktree"
mkdir -p "$T/.runs/$OUTSIDE_ROUND"
cp "$T/.runs/$COLLISION_ROUND/round.json" "$T/.runs/$OUTSIDE_ROUND/round.json"
git -C "$T" worktree add -b "$OUTSIDE_ROUND/worker" "$OUTSIDE_ROUND_WT" main >/dev/null
set +e
(cd "$T" && bash scripts/round.sh close "$OUTSIDE_ROUND") > "$TEST_ROOT/outside-round-close.out" 2>&1
OUTSIDE_ROUND_STATUS=$?
set -e
[ "$OUTSIDE_ROUND_STATUS" -eq 4 ] || fail 'close did not retain a round worktree outside AYC_WT_DIR'
grep -Fq "kept $OUTSIDE_ROUND_WT: outside AYC_WT_DIR" "$TEST_ROOT/outside-round-close.out" || fail 'close did not report outside AYC_WT_DIR'
[ -d "$OUTSIDE_ROUND_WT" ] || fail 'close removed a round worktree outside AYC_WT_DIR'
pass 'close reports and preserves round worktrees outside AYC_WT_DIR'

LINKED="$TEST_ROOT/linked-checkout"
git -C "$T" worktree add --detach "$LINKED" main >/dev/null
mkdir -p "$LINKED/scripts"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/round.sh" "$LINKED/scripts/"
set +e
(cd "$LINKED" && bash scripts/round.sh status "$ROUND") > "$TEST_ROOT/linked-root.out" 2>&1
LINKED_STATUS=$?
set -e
[ "$LINKED_STATUS" -eq 1 ] || fail 'round.sh ran from a linked worktree'
grep -Fq 'round.sh runs from the main checkout' "$TEST_ROOT/linked-root.out" || fail 'linked-worktree refusal did not identify the main checkout requirement'
rm -f "$LINKED/scripts/lib.sh" "$LINKED/scripts/round.sh"
rmdir "$LINKED/scripts"
git -C "$T" worktree remove "$LINKED"
pass 'round.sh derives and requires the main checkout regardless of AYC_MAIN_DIR'

for args in "worker 2026-10-09-nope bad --content -- true" "worker BAD bad --content -- true" "worker $ROUND Bad --content -- true"; do
  set +e
  (cd "$T" && bash scripts/round.sh $args) > "$TEST_ROOT/invalid.out" 2>&1
  INVALID_STATUS=$?
  set -e
  [ "$INVALID_STATUS" -eq 1 ] || fail "invalid worker input returned $INVALID_STATUS"
done
[ ! -e "$WT_DIR/$ROUND-bad" ] || fail 'invalid input created a worktree'
pass 'worker rejects unknown rounds and invalid round or worker names before creating a worktree'
