#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null 2>&1 && pwd -P)"
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }
if [ "$(uname -s)" != Darwin ]; then printf 'SKIP footprint-guard: needs macOS APFS\n'; exit 0; fi
T="$(mktemp -d "${TMPDIR:-/tmp}/ayc-footprint-guard-test.XXXXXX")" || fail 'could not create fixture directory'
T="$(cd "$T" >/dev/null 2>&1 && pwd -P)"
SLEEP_PID=''
cleanup() { if [ -n "$SLEEP_PID" ]; then kill "$SLEEP_PID" >/dev/null 2>&1 || true; wait "$SLEEP_PID" 2>/dev/null || true; fi; rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/repo/scripts" "$T/wt" "$T/deploy/apps/web/.next" "$T/deploy/scripts" "$T/home/Projects/ayc-deploy/apps/web/.next" "$T/owner-home/Projects/ayc-deploy/candidate/apps/web/.next" "$T/data/logs" "$T/store" "$T/outside/next-target" "$T/outside/web/apps/web/.next"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/footprint.sh" "$ROOT/scripts/wt-prune.sh" "$ROOT/scripts/footprint-guard.sh" "$T/repo/scripts/"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/footprint.sh" "$ROOT/scripts/wt-prune.sh" "$ROOT/scripts/footprint-guard.sh" "$T/deploy/scripts/"
git -C "$T/repo" init -b main >/dev/null
git -C "$T/repo" config user.name 'Footprint Guard Test'
git -C "$T/repo" config user.email 'footprint-guard@example.test'
printf 'fixture\n' > "$T/repo/seed.txt"
git -C "$T/repo" add seed.txt
git -C "$T/repo" commit -m 'fixture' >/dev/null
git -C "$T/repo" worktree add -b idle "$T/wt/idle" >/dev/null
git -C "$T/repo" worktree add -b busy "$T/wt/busy" >/dev/null
mkdir -p "$T/wt/idle/apps/web/.next" "$T/wt/idle/src" "$T/wt/idle/node_modules/pkg" "$T/wt/idle/docs/handoff/rounds" "$T/wt/busy/apps/web/.next" "$T/wt/deploy-shadow/apps/web" "$T/wt/symlink-next/apps/web" "$T/wt/symlink-web" "$T/repo/apps/web/.next" "$T/deploy/apps/web/.next"
ln -s "$T/deploy/apps/web/.next" "$T/wt/deploy-shadow/apps/web/.next"
ln -s "$T/deploy" "$T/wt/deploy-worktree"
ln -s "$T/home/Projects/ayc-deploy" "$T/wt/home-deploy-worktree"
ln -s "$T/outside/next-target" "$T/wt/symlink-next/apps/web/.next"
ln -s "$T/outside/web/apps" "$T/wt/symlink-web/apps"
dd if=/dev/urandom of="$T/wt/idle/apps/web/.next/idle.bin" bs=1048576 count=3 >/dev/null 2>&1
dd if=/dev/urandom of="$T/wt/busy/apps/web/.next/busy.bin" bs=1048576 count=1 >/dev/null 2>&1
cp -c "$T/wt/busy/apps/web/.next/busy.bin" "$T/cp-clone-check" || { printf 'SKIP footprint-guard: needs macOS APFS\n'; exit 0; }
dd if=/dev/urandom of="$T/repo/apps/web/.next/main.bin" bs=1048576 count=1 >/dev/null 2>&1
dd if=/dev/urandom of="$T/deploy/apps/web/.next/deploy.bin" bs=1048576 count=1 >/dev/null 2>&1
dd if=/dev/urandom of="$T/home/Projects/ayc-deploy/apps/web/.next/default-deploy.bin" bs=1048576 count=1 >/dev/null 2>&1
printf 'owner deployment\n' > "$T/owner-home/Projects/ayc-deploy/candidate/apps/web/.next/owner.bin"
dd if=/dev/urandom of="$T/outside/next-target/linked.bin" bs=1048576 count=1 >/dev/null 2>&1
dd if=/dev/urandom of="$T/outside/web/apps/web/.next/linked.bin" bs=1048576 count=1 >/dev/null 2>&1
printf 'source\n' > "$T/wt/idle/src/a.ts"
printf 'module\n' > "$T/wt/idle/node_modules/pkg/index.js"
printf 'handoff\n' > "$T/wt/idle/docs/handoff/rounds/note.md"
printf 'log\n' > "$T/data/logs/web.log"
printf 'store\n' > "$T/store/package"
(cd "$T/wt/busy" && exec sleep 300) &
SLEEP_PID=$!
sleep 1
export AYC_MAIN_DIR="$T/repo" AYC_WT_DIR="$T/wt" AYC_DEPLOY_DIR="$T/deploy" AYC_DATA_DIR="$T/data" AYC_PNPM_STORE="$T/store" AYC_BUDGET_FREE_GB=0
cd "$T"
inventory() { find "$T/repo" "$T/wt" "$T/deploy" "$T/home/Projects/ayc-deploy" "$T/data" "$T/store" "$T/outside" "$T/cp-clone-check" -print | sort; }
BEFORE="$(inventory)"
set +e
/bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run > "$T/dry-run.txt" 2>&1
STATUS=$?
set -e
[ "$STATUS" -eq 0 ] || fail '--dry-run did not exit 0'
grep -E '^\[dry-run\] delete ' "$T/dry-run.txt" | grep -Fq "$T/wt/idle/apps/web/.next" || fail '--dry-run omitted idle candidate'
if grep -E '^(\[dry-run\] )?delete ' "$T/dry-run.txt" | grep -Fq "$T/wt/busy/apps/web/.next"; then fail '--dry-run marked busy output for deletion'; fi
[ "$BEFORE" = "$(inventory)" ] || fail '--dry-run changed fixture inventory'
pass '--dry-run reports idle output and deletes nothing'
OTHER_GIT="$T/other-git"
mkdir -p "$OTHER_GIT"
git -C "$OTHER_GIT" init -b elsewhere >/dev/null
env GIT_DIR="$OTHER_GIT/.git" GIT_WORK_TREE="$OTHER_GIT" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/git-env-candidates.json" || fail 'guard honored inherited GIT_DIR/GIT_WORK_TREE'
/usr/bin/python3 - "$T/git-env-candidates.json" "$T/wt/idle/apps/web/.next" <<'PY' || fail 'guard did not scan AYC_WT_DIR after clearing inherited Git environment'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
paths = {item["path"] for item in data["candidates"]}
assert sys.argv[2] in paths
PY
pass 'footprint guard clears inherited GIT_DIR and GIT_WORK_TREE and scans AYC_WT_DIR'
mkdir -p "$T/failing-bin"
cat > "$T/failing-bin/lsof" <<'LOSF'
#!/bin/sh
exit 1
LOSF
chmod +x "$T/failing-bin/lsof"
PATH="$T/failing-bin:$PATH" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/lsof-failed.json" 2> "$T/lsof-failed.err" || fail 'lsof-failure dry-run failed'
/usr/bin/python3 - "$T/lsof-failed.json" "$T" <<'PY' || fail 'lsof failure did not keep every non-deploy candidate'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
for path in ("/wt/idle/apps/web/.next", "/wt/busy/apps/web/.next", "/repo/apps/web/.next"):
    assert items[prefix + path]["action"] == "keep"
    assert items[prefix + path]["reason"] == "in use"
assert "inside deploy directory" == items[prefix + "/wt/deploy-shadow/apps/web/.next"]["reason"]
PY
grep -Fq 'lsof failed; treating every candidate as in use' "$T/lsof-failed.err" || fail 'lsof failure warning missing from stderr'
[ "$BEFORE" = "$(inventory)" ] || fail 'lsof failure run changed fixture inventory'
pass 'lsof failure keeps candidates and leaves JSON output parseable'

CASE_WT_DIR="$(printf '%s' "$T/wt" | tr '[:lower:]' '[:upper:]')"
CASE_DEPLOY_DIR="$(printf '%s' "$T/deploy" | tr '[:lower:]' '[:upper:]')"
AYC_WT_DIR="$CASE_WT_DIR" AYC_DEPLOY_DIR="$CASE_DEPLOY_DIR" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/case-variant.json" || fail 'case-variant paths failed'
/usr/bin/python3 - "$T/case-variant.json" "$T" <<'PY' || fail 'case-variant paths missed busy or deploy protection'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"].lower(): item for item in data["candidates"]}
assert items[(prefix + "/wt/busy/apps/web/.next").lower()]["action"] == "keep"
assert items[(prefix + "/wt/deploy-worktree/apps/web/.next").lower()]["reason"] == "inside deploy directory"
PY
pass 'case-variant worktree and deploy paths retain protection'

ln -s "$T/wt" "$T/wt-link"
AYC_WT_DIR="$T/wt-link" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/wt-dir-symlink.json" 2> "$T/wt-dir-symlink.err" || fail 'symlinked AYC_WT_DIR dry-run failed'
grep -Fq 'every worktree candidate will be kept' "$T/wt-dir-symlink.err" || fail 'symlinked AYC_WT_DIR warning missing'
[ "$(grep -Fc 'every worktree candidate will be kept' "$T/wt-dir-symlink.err")" -eq 1 ] || fail 'symlinked AYC_WT_DIR warning was not emitted once'
/usr/bin/python3 - "$T/wt-dir-symlink.json" "$T" <<'PY' || fail 'symlinked AYC_WT_DIR did not keep worktree candidates'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
for worktree in ("idle", "busy"):
    item = items[prefix + "/wt/" + worktree + "/apps/web/.next"]
    assert item["action"] == "keep" and item["reason"] == "symlinked path"
PY
pass 'symlinked AYC_WT_DIR warns once and keeps worktree candidates'

HOME="$T/home" AYC_DEPLOY_DIR="$T/deploy" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/both-deploy-roots.json" || fail 'default and override deploy roots failed'
/usr/bin/python3 - "$T/both-deploy-roots.json" "$T" <<'PY' || fail 'default deploy root was not protected alongside override'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
for path in ("/wt/deploy-shadow/apps/web/.next", "/wt/home-deploy-worktree/apps/web/.next"):
    assert items[prefix + path]["action"] == "keep"
    assert items[prefix + path]["reason"] == "inside deploy directory"
PY
pass 'default deploy and explicit deploy override are both protected'

env -u AYC_DEPLOY_DIR HOME="$T/home-without-deploy" AYC_OWNER_HOME="$T/owner-home" AYC_WT_DIR="$T/owner-home/Projects/ayc-deploy" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/owner-deploy.json" || fail 'owner-home deploy protection failed when HOME differed'
/usr/bin/python3 - "$T/owner-deploy.json" "$T" <<'PY' || fail 'owner-home deploy candidate was not explicitly protected'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
candidate = prefix + "/owner-home/Projects/ayc-deploy/candidate/apps/web/.next"
assert items[candidate]["action"] == "keep" and items[candidate]["reason"] == "inside deploy directory"
PY
[ -f "$T/owner-home/Projects/ayc-deploy/candidate/apps/web/.next/owner.bin" ] || fail 'owner-home deploy output changed'
pass 'owner-home deploy is protected when HOME points elsewhere and no override is set'

REAL_OWNER_HOME="$(/usr/bin/python3 -c 'import os,pwd;print(pwd.getpwuid(os.getuid()).pw_dir)' 2>/dev/null || true)"
REAL_OWNER_DEPLOY="$REAL_OWNER_HOME/Projects/ayc-deploy"
if [ -d "$REAL_OWNER_DEPLOY" ]; then
  REAL_OWNER_CANONICAL="$(cd -P "$REAL_OWNER_DEPLOY" && /bin/pwd -P)"
  HOME="$T/home-without-deploy" env -u AYC_OWNER_HOME -u AYC_DEPLOY_DIR /bin/bash -c '. "$1"; protected_deploy_roots' _ "$T/repo/scripts/lib.sh" > "$T/real-owner-roots.txt" || fail 'protected deploy root helper failed with HOME overridden'
  grep -Fqx "$REAL_OWNER_CANONICAL" "$T/real-owner-roots.txt" || fail 'real owner deploy root was missing when HOME was overridden'
  mkdir -p "$T/wt/real-owner-probe/apps/web"
  ln -s "$REAL_OWNER_DEPLOY" "$T/wt/real-owner-probe/apps/web/.next"
  env -u AYC_OWNER_HOME -u AYC_DEPLOY_DIR HOME="$T/home-without-deploy" AYC_WT_DIR="$T/wt" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/real-owner-candidate.json" || fail 'guard failed against the real owner deploy candidate'
  /usr/bin/python3 - "$T/real-owner-candidate.json" "$T/wt/real-owner-probe/apps/web/.next" <<'PY' || fail 'guard did not keep the candidate inside the real owner deploy identity'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
item = next(item for item in data["candidates"] if item["path"] == sys.argv[2])
assert item["action"] == "keep" and item["reason"] == "inside deploy directory"
PY
  pass 'real owner deploy stays protected when HOME is overridden and owner override is unset'
else
  printf 'NOTE footprint-guard: real owner deploy path is absent; owner-path integration skipped\n'
fi
BEFORE="$(inventory)"

/bin/bash "$T/deploy/scripts/footprint-guard.sh" --report-only --json > "$T/deploy-copy.json" || fail 'guard copy in deploy failed'
/usr/bin/python3 - "$T/deploy-copy.json" "$T" <<'PY' || fail 'deploy-installed guard did not use the main checkout'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
assert data["before"]["targets"][0]["path"] == prefix + "/repo"
assert data["before"]["disk"]["path"] == prefix + "/repo"
assert sum(target["path"] == prefix + "/deploy" for target in data["before"]["targets"]) == 1
assert items[prefix + "/deploy/apps/web/.next"]["action"] == "keep"
assert items[prefix + "/deploy/apps/web/.next"]["reason"] == "inside deploy directory"
assert set(data["leftovers"]) == {prefix + "/wt/idle", prefix + "/wt/busy"}
assert any(prefix + "/wt/idle" in line for line in data["wt_prune"])
assert any(prefix + "/wt/busy" in line for line in data["wt_prune"])
PY
pass 'deploy-installed guard protects deploy output and lists fixture worktrees'

set +e
AYC_DEPLOY_DIR="$T/missing-deploy" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run > "$T/missing-deploy.txt" 2>&1
STATUS=$?
set -e
[ "$STATUS" -eq 1 ] || fail 'missing explicit deploy directory did not exit 1'
grep -Fq 'AYC_DEPLOY_DIR does not exist' "$T/missing-deploy.txt" || fail 'missing deploy error was unclear'
AFTER_MISSING_DEPLOY="$(inventory)"
if [ "$BEFORE" != "$AFTER_MISSING_DEPLOY" ]; then
  diff -u <(printf '%s\n' "$BEFORE") <(printf '%s\n' "$AFTER_MISSING_DEPLOY") >&2 || true
  fail 'missing deploy check changed fixture inventory'
fi
pass 'missing explicit deploy directory fails without changes'

set +e
/bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --report-only > "$T/conflicting-flags.txt" 2>&1
FLAGS_STATUS=$?
/bin/bash "$T/repo/scripts/footprint-guard.sh" --unknown > "$T/unknown-option.txt" 2>&1
UNKNOWN_STATUS=$?
set -e
[ "$FLAGS_STATUS" -eq 1 ] || fail 'conflicting modes did not exit 1'
[ "$UNKNOWN_STATUS" -eq 1 ] || fail 'unknown option did not exit 1'
for budget_name in REAL FREE SHOWN; do
  for invalid in -1 nan inf ''; do
    set +e
    env "AYC_BUDGET_${budget_name}_GB=$invalid" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run > "$T/invalid-budget.txt" 2>&1
    STATUS=$?
    set -e
    [ "$STATUS" -eq 1 ] || fail "invalid $budget_name budget '$invalid' did not exit 1"
  done
done
pass 'invalid flags and non-finite or negative budgets exit 1'

mkdir -p "$T/notify-bin"
cat > "$T/notify-bin/osascript" <<'OSA'
#!/bin/sh
printf 'CALL\n' >> "$OSASCRIPT_LOG"
for arg in "$@"; do printf '%s\n' "$arg" >> "$OSASCRIPT_LOG"; done
OSA
chmod +x "$T/notify-bin/osascript"
set +e
PATH="$T/notify-bin:$PATH" OSASCRIPT_LOG="$T/notify.log" AYC_BUDGET_REAL_GB=0.000001 /bin/bash "$T/repo/scripts/footprint-guard.sh" --report-only --notify > "$T/notify-block.txt" 2>&1
NOTIFY_STATUS=$?
set -e
[ "$NOTIFY_STATUS" -eq 2 ] || fail 'notify budget case did not block'
/usr/bin/python3 - "$T/notify.log" <<'PY' || fail 'osascript did not receive the BLOCK line as its last argument once'
import sys
lines = open(sys.argv[1], encoding="utf-8").read().splitlines()
assert lines.count("CALL") == 1
assert lines[-1].startswith("BLOCK: real usage ")
PY
rm -f "$T/notify.log"
PATH="$T/notify-bin:$PATH" OSASCRIPT_LOG="$T/notify.log" /bin/bash "$T/repo/scripts/footprint-guard.sh" --report-only --notify > "$T/notify-ok.txt" 2>&1 || fail 'notify ok case failed'
[ ! -e "$T/notify.log" ] || fail 'osascript was called for an ok result'
pass '--notify passes the block as an argument and stays quiet when ok'

mkdir -p "$T/empty-lsof-bin"
cat > "$T/empty-lsof-bin/lsof" <<'LSOF'
#!/bin/sh
exit 0
LSOF
chmod +x "$T/empty-lsof-bin/lsof"
(cd "$T/wt/idle" && PATH="$T/empty-lsof-bin:$PATH" /bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/current-dir.json") || fail 'current-directory guard run failed'
/usr/bin/python3 - "$T/current-dir.json" "$T" <<'PY' || fail 'current directory did not keep idle candidate'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
path = sys.argv[2] + "/wt/idle/apps/web/.next"
item = next(item for item in data["candidates"] if item["path"] == path)
assert item["action"] == "keep" and item["reason"] == "current directory"
PY
pass 'current directory inside a worktree keeps its output'

mkdir -p "$T/fresh-lsof-bin"
cat > "$T/fresh-lsof-bin/lsof" <<'LSOF'
#!/bin/sh
if [ ! -f "$LSOF_COUNT_FILE" ]; then
  printf '1\n' > "$LSOF_COUNT_FILE"
  exit 0
fi
count="$(cat "$LSOF_COUNT_FILE")"
printf '%s\n' "$((count + 1))" > "$LSOF_COUNT_FILE"
printf 'n%s\n' "$IDLE_ROOT" "$BUSY_ROOT" "$MAIN_ROOT"
LSOF
chmod +x "$T/fresh-lsof-bin/lsof"
PATH="$T/fresh-lsof-bin:$PATH" LSOF_COUNT_FILE="$T/lsof-count" IDLE_ROOT="$T/wt/idle" BUSY_ROOT="$T/wt/busy" MAIN_ROOT="$T/repo" /bin/bash "$T/repo/scripts/footprint-guard.sh" --json > "$T/fresh-lsof.json" || fail 'fresh-lsof run failed'
/usr/bin/python3 - "$T/fresh-lsof.json" "$T" <<'PY' || fail 'fresh lsof did not retain candidates that became busy'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
for path in ("/wt/idle/apps/web/.next", "/repo/apps/web/.next"):
    assert items[prefix + path]["action"] == "keep"
    assert items[prefix + path]["reason"] == "in use"
PY
[ "$(cat "$T/lsof-count")" -ge 3 ] || fail 'fresh lsof snapshot was not repeated before deletions'
[ "$BEFORE" = "$(inventory)" ] || fail 'fresh-lsof run changed fixture inventory'
pass 'fresh lsof snapshots keep candidates that become busy'

set +e
/bin/bash "$T/repo/scripts/footprint-guard.sh" --report-only --fail-on-leftovers > "$T/report-only.txt" 2>&1
STATUS=$?
set -e
[ "$STATUS" -eq 3 ] || fail '--report-only did not report two leftovers with exit 3'
grep -Fq 'leftovers: 2' "$T/report-only.txt" || fail '--report-only did not count two leftovers'
grep -Fq "unused $T/wt/idle/apps/web/.next" "$T/report-only.txt" || fail '--report-only omitted unused candidate'
if grep -E '^(\[dry-run\] )?delete ' "$T/report-only.txt"; then fail '--report-only emitted a delete action'; fi
[ "$BEFORE" = "$(inventory)" ] || fail '--report-only changed fixture inventory'
pass '--report-only keeps output and fails on two leftovers'
/bin/bash "$T/repo/scripts/footprint-guard.sh" --dry-run --json > "$T/candidates.json" || fail 'candidate JSON dry-run failed'
/usr/bin/python3 - "$T/candidates.json" "$T" <<'PY' || fail 'JSON candidate actions/reasons did not match fixture'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
items = {item["path"]: item for item in data["candidates"]}
assert items[prefix + "/wt/idle/apps/web/.next"]["action"] == "would-delete", items
assert items[prefix + "/repo/apps/web/.next"]["action"] == "would-delete", items
assert items[prefix + "/wt/busy/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/busy/apps/web/.next"]["reason"] == "in use", items
assert items[prefix + "/wt/deploy-shadow/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/deploy-shadow/apps/web/.next"]["reason"] == "inside deploy directory", items
assert items[prefix + "/wt/deploy-worktree/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/deploy-worktree/apps/web/.next"]["reason"] == "inside deploy directory", items
assert items[prefix + "/wt/home-deploy-worktree/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/home-deploy-worktree/apps/web/.next"]["reason"] == "symlinked path", items
assert items[prefix + "/wt/symlink-next/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/symlink-next/apps/web/.next"]["reason"] == "symlink", items
assert items[prefix + "/wt/symlink-web/apps/web/.next"]["action"] == "keep", items
assert items[prefix + "/wt/symlink-web/apps/web/.next"]["reason"] == "symlinked path", items
assert all(prefix + "/deploy" not in item["path"] for item in data["candidates"])
PY
set +e
/bin/bash "$T/repo/scripts/footprint-guard.sh" --fail-on-leftovers --json > "$T/real-run.json" 2>&1
STATUS=$?
set -e
[ "$STATUS" -eq 3 ] || fail "real run returned $STATUS instead of expected exit 3"
[ ! -e "$T/wt/idle/apps/web/.next" ] || fail 'idle output remains after real run'
[ ! -e "$T/repo/apps/web/.next" ] || fail 'main fixture output remains after real run'
[ -e "$T/wt/busy/apps/web/.next/busy.bin" ] || fail 'busy output was deleted'
[ -L "$T/wt/symlink-next/apps/web/.next" ] || fail 'symlinked .next was removed'
[ -L "$T/wt/symlink-web/apps" ] || fail 'symlinked apps/web parent was removed'
[ -L "$T/wt/deploy-worktree" ] || fail 'deploy worktree symlink was removed'
[ -e "$T/deploy/apps/web/.next/deploy.bin" ] || fail 'deploy output was deleted'
[ -e "$T/home/Projects/ayc-deploy/apps/web/.next/default-deploy.bin" ] || fail 'default deploy output was deleted'
[ -e "$T/wt/idle/src/a.ts" ] || fail 'source file was deleted'
[ -e "$T/wt/idle/node_modules/pkg/index.js" ] || fail 'node_modules file was deleted'
[ -e "$T/wt/idle/docs/handoff/rounds/note.md" ] || fail 'handoff file was deleted'
[ -e "$T/data/logs/web.log" ] || fail 'run log was deleted'
[ -e "$T/store/package" ] || fail 'pnpm store file was deleted'
/usr/bin/python3 - "$T/real-run.json" <<'PY' || fail 'reclaimed real bytes differ from 4 MiB by over 5 percent'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
assert abs(data["reclaimed_real_bytes"] - 4 * 1024 * 1024) <= 0.05 * 4 * 1024 * 1024
items = {item["path"]: item for item in data["candidates"]}
assert items[sys.argv[1].replace("/real-run.json", "/wt/idle/apps/web/.next")]["action"] == "delete"
assert items[sys.argv[1].replace("/real-run.json", "/repo/apps/web/.next")]["action"] == "delete"
busy = items[sys.argv[1].replace("/real-run.json", "/wt/busy/apps/web/.next")]
assert busy["action"] == "keep" and busy["reason"] == "in use"
deploy = items[sys.argv[1].replace("/real-run.json", "/wt/deploy-shadow/apps/web/.next")]
assert deploy["action"] == "keep" and deploy["reason"] == "inside deploy directory"
PY
pass 'real run deletes only idle .next output and preserves protected files'

mkdir -p "$T/wt/idle/apps/web/.next" "$T/home-no-deploy/Projects"
dd if=/dev/urandom of="$T/wt/idle/apps/web/.next/no-deploy.bin" bs=1024 count=1 >/dev/null 2>&1
ln -s "$T/repo" "$T/home-no-deploy/Projects/ayc"
[ ! -e "$T/home-no-deploy/Projects/ayc-deploy" ] || fail 'no-deploy fixture unexpectedly has a deploy directory'
env -u AYC_MAIN_DIR -u AYC_DEPLOY_DIR HOME="$T/home-no-deploy" /bin/bash "$T/repo/scripts/footprint-guard.sh" --json > "$T/no-deploy-delete.json" || fail 'delete mode failed without deploy roots under /bin/bash'
[ ! -e "$T/wt/idle/apps/web/.next" ] || fail 'no-deploy delete mode kept idle output'
pass 'delete mode removes idle output under /bin/bash when no deploy root exists'

mkdir -p "$T/wt/idle/apps/web/.next" "$T/repo/apps/web/.next"
dd if=/dev/urandom of="$T/wt/idle/apps/web/.next/case-delete.bin" bs=1024 count=1 >/dev/null 2>&1
dd if=/dev/urandom of="$T/repo/apps/web/.next/case-delete.bin" bs=1024 count=1 >/dev/null 2>&1
AYC_DEPLOY_DIR="$CASE_DEPLOY_DIR" /bin/bash "$T/repo/scripts/footprint-guard.sh" --json > "$T/case-deploy-delete.json" || fail 'case-variant deploy delete-mode run failed'
[ -e "$T/deploy/apps/web/.next/deploy.bin" ] || fail 'case-variant deploy path allowed deletion'
pass 'delete mode protects deploy output when AYC_DEPLOY_DIR has different case'

mkdir -p "$T/wt/idle/apps/web/.next" "$T/repo/apps/web/.next" "$T/home-copy/Projects"
dd if=/dev/urandom of="$T/wt/idle/apps/web/.next/home-delete.bin" bs=1024 count=1 >/dev/null 2>&1
dd if=/dev/urandom of="$T/repo/apps/web/.next/home-delete.bin" bs=1024 count=1 >/dev/null 2>&1
ln -s "$T/repo" "$T/home-copy/Projects/ayc"
ln -s "$T/deploy" "$T/home-copy/Projects/ayc-deploy"
mkdir -p "$T/deploy/candidate-worktree/apps/web/.next"
printf 'protected candidate\n' > "$T/deploy/candidate-worktree/apps/web/.next/protected.bin"
env -u AYC_MAIN_DIR -u AYC_DEPLOY_DIR HOME="$T/home-copy" AYC_WT_DIR="$T/deploy" /bin/bash "$T/deploy/scripts/footprint-guard.sh" --json > "$T/deploy-home-delete.json" || fail 'deployed-copy HOME-selected delete-mode run failed'
[ -e "$T/deploy/apps/web/.next/deploy.bin" ] || fail 'deployed-copy guard deleted deploy output'
/usr/bin/python3 - "$T/deploy-home-delete.json" "$T" <<'PY' || fail 'deployed-copy HOME run did not list fixture worktrees or keep deploy output'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
prefix = sys.argv[2]
assert set(data["leftovers"]) == {prefix + "/wt/idle", prefix + "/wt/busy"}
items = {item["path"]: item for item in data["candidates"]}
assert items[prefix + "/deploy/apps/web/.next"]["action"] == "keep"
assert items[prefix + "/deploy/apps/web/.next"]["reason"] == "inside deploy directory"
assert items[prefix + "/deploy/candidate-worktree/apps/web/.next"]["action"] == "keep"
assert items[prefix + "/deploy/candidate-worktree/apps/web/.next"]["reason"] == "inside deploy directory"
assert any(prefix + "/wt/idle" in line for line in data["wt_prune"])
assert any(prefix + "/wt/busy" in line for line in data["wt_prune"])
PY
pass 'deployed-copy delete mode selects HOME checkout and protects deploy output'

set +e
AYC_BUDGET_REAL_GB=0.000001 /bin/bash "$T/repo/scripts/footprint-guard.sh" > "$T/real-budget.txt" 2>&1
REAL_STATUS=$?
AYC_BUDGET_FREE_GB=100000 /bin/bash "$T/repo/scripts/footprint-guard.sh" > "$T/free-budget.txt" 2>&1
FREE_STATUS=$?
AYC_BUDGET_SHOWN_GB=0.000001 /bin/bash "$T/repo/scripts/footprint-guard.sh" > "$T/shown-budget.txt" 2>&1
SHOWN_STATUS=$?
set -e
[ "$REAL_STATUS" -eq 2 ] && grep -Fq 'BLOCK: real usage' "$T/real-budget.txt" || fail 'real budget did not block with cause'
[ "$FREE_STATUS" -eq 2 ] && grep -Fq 'BLOCK: free space' "$T/free-budget.txt" || fail 'free budget did not block with cause'
[ "$SHOWN_STATUS" -eq 0 ] && grep -Fq 'WARN: shown usage' "$T/shown-budget.txt" || fail 'shown budget did not warn without blocking'
pass 'real and free budgets block while shown budget warns'
/usr/bin/python3 - "$T/real-run.json" "$T/wt/idle" "$T/wt/busy" <<'PY' || fail 'wt-prune output omitted worktrees'
import json, sys
lines = "\n".join(json.load(open(sys.argv[1], encoding="utf-8"))["wt_prune"])
assert sys.argv[2] in lines and sys.argv[3] in lines
PY
[ -d "$T/wt/idle" ] && [ -d "$T/wt/busy" ] || fail 'guard removed a worktree'
pass 'wt-prune preview names both worktrees and guard keeps them'
/usr/bin/python3 - "$T/deploy-home-delete.json" "$T/deploy" <<'PY' || fail 'deploy path did not appear as a protected candidate action'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
path = sys.argv[2] + "/candidate-worktree/apps/web/.next"
item = next(item for item in data["candidates"] if item["path"] == path)
assert item["action"] == "keep" and item["reason"] == "inside deploy directory"
PY
[ -e "$T/deploy/apps/web/.next/deploy.bin" ] && [ -e "$T/deploy/candidate-worktree/apps/web/.next/protected.bin" ] || fail 'deploy candidate changed'
pass 'deploy worktree-shaped candidate is scanned and explicitly kept'
