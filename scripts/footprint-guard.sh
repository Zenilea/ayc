#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
. "$SCRIPT_DIR/lib.sh"
clear_git_env
ROOT="$(repo_root)"
SCRIPT_ROOT="$ROOT"
if [ "${AYC_MAIN_DIR+x}" = x ]; then MAIN_DIR="$AYC_MAIN_DIR"; else MAIN_DIR="$HOME/Projects/ayc"; fi

# Decimal GB thresholds. Environment overrides are intended for fixtures.
AYC_BUDGET_REAL_GB="${AYC_BUDGET_REAL_GB-8}"
AYC_BUDGET_FREE_GB="${AYC_BUDGET_FREE_GB-40}"
AYC_BUDGET_SHOWN_GB="${AYC_BUDGET_SHOWN_GB-20}"

usage() {
  cat <<'USAGE'
Usage: bash scripts/footprint-guard.sh [--dry-run | --report-only] [--fail-on-leftovers] [--notify] [--json] [-h|--help]

Remove unused apps/web/.next output, report worktree prune candidates, and
apply the AYC disk budget. Default budgets: real <= 8 GB, free >= 40 GB,
shown <= 20 GB (warning only). A shown-size warning alone does not notify.
Set AYC_MAIN_DIR to select the main checkout.
Exit codes: 0 within budget, 1 usage or internal error, 2 over budget,
3 leftovers with --fail-on-leftovers.
USAGE
}

DRY_RUN=0
REPORT_ONLY=0
FAIL_ON_LEFTOVERS=0
NOTIFY=0
JSON=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --report-only) REPORT_ONLY=1; shift ;;
    --fail-on-leftovers) FAIL_ON_LEFTOVERS=1; shift ;;
    --notify) NOTIFY=1; shift ;;
    --json) JSON=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done
[ "$DRY_RUN" -eq 0 ] || [ "$REPORT_ONLY" -eq 0 ] || die '--dry-run and --report-only cannot be combined'

if /usr/bin/python3 - "$AYC_BUDGET_REAL_GB" "$AYC_BUDGET_FREE_GB" "$AYC_BUDGET_SHOWN_GB" <<'PY'
import math, sys
try:
    values = [float(value) for value in sys.argv[1:]]
except ValueError:
    raise SystemExit(1)
if not all(math.isfinite(value) and value >= 0 for value in values):
    raise SystemExit(1)
PY
then :; else die 'budget values must be finite, non-negative decimal GB values'; fi

[ -d "$MAIN_DIR" ] || die "main checkout is not a directory: $MAIN_DIR"
MAIN_DIR="$(canonical_dir "$MAIN_DIR")" || die 'could not resolve main checkout'
MAIN_TOP="$(git -C "$MAIN_DIR" rev-parse --show-toplevel 2>/dev/null)" || die "main directory is not a git checkout: $MAIN_DIR"
MAIN_ID="$(file_identity "$MAIN_DIR")" || die "could not identify main checkout: $MAIN_DIR"
MAIN_TOP_ID="$(file_identity "$MAIN_TOP")" || die "could not identify main checkout root: $MAIN_TOP"
[ "$MAIN_ID" = "$MAIN_TOP_ID" ] || die "AYC_MAIN_DIR must be the git checkout root: $MAIN_DIR"
COMMON_DIR="$(git -C "$MAIN_DIR" rev-parse --git-common-dir 2>/dev/null)" || die "could not identify main git directory: $MAIN_DIR"
case "$COMMON_DIR" in /*) ;; *) COMMON_DIR="$MAIN_DIR/$COMMON_DIR" ;; esac
COMMON_DIR="$(cd -P "$COMMON_DIR" >/dev/null 2>&1 && pwd -P)" || die "could not resolve main git directory: $COMMON_DIR"
[ "$COMMON_DIR" = "$MAIN_DIR/.git" ] || die "AYC_MAIN_DIR must be a main checkout, not a linked worktree: $MAIN_DIR"

DEPLOY_DIRS=()
DEPLOY_IDS=()
add_deploy_root() {
  local path="$1" resolved identity existing_id
  [ -d "$path" ] || return 0
  resolved="$(canonical_dir "$path")" || die "could not resolve deploy directory: $path"
  identity="$(file_identity "$resolved")" || die "could not identify deploy directory: $path"
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for existing_id in "${DEPLOY_IDS[@]}"; do [ "$existing_id" != "$identity" ] || return 0; done
  fi
  DEPLOY_DIRS[${#DEPLOY_DIRS[@]}]="$resolved"
  DEPLOY_IDS[${#DEPLOY_IDS[@]}]="$identity"
}
PROTECTED_DEPLOYS="$(protected_deploy_roots)" || die 'could not list protected deploy directories'
while IFS= read -r deploy_path; do
  [ -n "$deploy_path" ] && add_deploy_root "$deploy_path"
done <<EOF
$PROTECTED_DEPLOYS
EOF
if [ "${AYC_DEPLOY_DIR+x}" = x ]; then
  [ -d "$AYC_DEPLOY_DIR" ] || die "AYC_DEPLOY_DIR does not exist: $AYC_DEPLOY_DIR"
  add_deploy_root "$AYC_DEPLOY_DIR"
fi

if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
  for deploy_id in "${DEPLOY_IDS[@]}"; do
    if path_is_inside_identity "$MAIN_DIR" "$deploy_id"; then
      die "main checkout is inside a protected deploy directory: $MAIN_DIR"
    fi
  done
fi
export AYC_MAIN_DIR="$MAIN_DIR"

TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ayc-footprint-guard.XXXXXX")" || die 'could not create temporary directory'
cleanup() {
  for temp_file in "$TMP_ROOT"/*; do [ -f "$temp_file" ] && unlink "$temp_file"; done
  rmdir "$TMP_ROOT"
}
trap cleanup EXIT

if [ "${AYC_DEPLOY_DIR+x}" != x ]; then
  DEFAULT_DEPLOY_DIR="${HOME:-}/Projects/ayc-deploy"
  if [ -d "$DEFAULT_DEPLOY_DIR" ]; then AYC_DEPLOY_DIR="$DEFAULT_DEPLOY_DIR"; export AYC_DEPLOY_DIR; else unset AYC_DEPLOY_DIR; fi
fi
WT_DIR="${AYC_WT_DIR:-$HOME/Projects/ayc-wt}"
WT_DIR_INPUT="$WT_DIR"
if [ -d "$WT_DIR" ]; then WT_DIR="$(canonical_dir "$WT_DIR")" || die "could not resolve worktree directory: $WT_DIR"; fi
WT_DIR_SYMLINK=0
if [ -L "$WT_DIR_INPUT" ]; then
  WT_DIR_SYMLINK=1
  log 'WARNING: AYC_WT_DIR is a symlink; every worktree candidate will be kept' >&2
fi
CURRENT_DIR="$(canonical_dir "$PWD")" || die 'could not resolve current directory'

bash "$SCRIPT_DIR/footprint.sh" --json > "$TMP_ROOT/before.json" || die 'could not measure AYC footprint before cleanup'

capture_lsof() {
  if command -v lsof >/dev/null 2>&1; then
    if LSOF_OUTPUT="$(lsof -d cwd -Fn 2>/dev/null)"; then LSOF_FAILED=0; else LSOF_FAILED=1; log 'WARNING: lsof failed; treating every candidate as in use' >&2; fi
  else
    LSOF_OUTPUT=''
    LSOF_FAILED=1
    log 'WARNING: lsof is unavailable; treating every candidate as in use' >&2
  fi
}
capture_lsof

CANDIDATE_PATHS=()
CANDIDATE_ACTIONS=()
CANDIDATE_REASONS=()
CANDIDATE_BYTES=()
RECLAIMED=0
record_candidate() {
  CANDIDATE_PATHS[${#CANDIDATE_PATHS[@]}]="$1"
  CANDIDATE_ACTIONS[${#CANDIDATE_ACTIONS[@]}]="$2"
  CANDIDATE_REASONS[${#CANDIDATE_REASONS[@]}]="$3"
  CANDIDATE_BYTES[${#CANDIDATE_BYTES[@]}]="$4"
}

scan_candidate() {
  local candidate="$1" origin="$2" real_path checkout checkout_real checkout_id reason='' action bytes=0 output
  local base parent expected deploy_id
  [ -d "$candidate" ] || [ -L "$candidate" ] || return 0

  # This absolute production exclusion is deliberately the first candidate check.
  real_path="$(canonical_dir "$candidate")" || real_path="$candidate"
  checkout="$(dirname "$(dirname "$(dirname "$candidate")")")"
  checkout_real="$(canonical_dir "$checkout")" || checkout_real="$checkout"
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for deploy_id in "${DEPLOY_IDS[@]}"; do
      if path_is_inside_identity "$real_path" "$deploy_id" || path_is_inside_identity "$checkout_real" "$deploy_id"; then
        record_candidate "$candidate" keep 'inside deploy directory' 0
        return 0
      fi
    done
  fi
  base="$(basename "$candidate")"
  parent="$(basename "$(dirname "$candidate")")"
  if [ "$base" != .next ] || [ "$parent" != web ]; then record_candidate "$candidate" keep 'unexpected path' 0; return 0; fi
  if [ -L "$candidate" ]; then record_candidate "$candidate" keep 'symlink' 0; return 0; fi
  if { [ "$origin" = worktree ] && { [ "$WT_DIR_SYMLINK" -eq 1 ] || [ -L "$checkout" ]; }; } || [ -L "$checkout/apps" ] || [ -L "$checkout/apps/web" ]; then
    record_candidate "$candidate" keep 'symlinked path' 0
    return 0
  fi
  expected="$checkout_real/apps/web/.next"
  if [ "$real_path" != "$expected" ]; then record_candidate "$candidate" keep 'symlinked path' 0; return 0; fi
  checkout_id="$(file_identity "$checkout_real")" || die "could not identify candidate checkout: $checkout_real"
  if [ "$LSOF_FAILED" -eq 1 ] || cwd_in_use "$checkout_real" "$LSOF_OUTPUT"; then record_candidate "$candidate" keep 'in use' 0; return 0; fi
  if path_is_inside_identity "$CURRENT_DIR" "$checkout_id"; then record_candidate "$candidate" keep 'current directory' 0; return 0; fi

  output="$(bash "$SCRIPT_DIR/footprint.sh" --json --target "$real_path")" || die "could not measure candidate: $candidate"
  bytes="$(printf '%s' "$output" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin)["targets"][0]["real_bytes"])')" || die "invalid candidate measurement: $candidate"
  if [ "$REPORT_ONLY" -eq 1 ]; then
    action=unused
    reason='unused build output'
  elif [ "$DRY_RUN" -eq 1 ]; then
    action=would-delete
    reason='unused build output'
  else
    capture_lsof
    if [ "$LSOF_FAILED" -eq 1 ] || cwd_in_use "$checkout_real" "$LSOF_OUTPUT"; then record_candidate "$candidate" keep 'in use' 0; return 0; fi
    fresh_real_path="$(canonical_dir "$candidate")" || fresh_real_path=''
    expected="$checkout_real/apps/web/.next"
    if [ -z "$fresh_real_path" ] || [ "$fresh_real_path" != "$expected" ] || [ -L "$candidate" ] || [ -L "$checkout/apps" ] || [ -L "$checkout/apps/web" ]; then
      record_candidate "$candidate" keep 'changed before delete' 0
      return 0
    fi
    if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
      for deploy_id in "${DEPLOY_IDS[@]}"; do
        if path_is_inside_identity "$fresh_real_path" "$deploy_id" || path_is_inside_identity "$checkout_real" "$deploy_id"; then
          record_candidate "$candidate" keep 'changed before delete' 0
          return 0
        fi
      done
    fi
    web_dir="$checkout/apps/web"
    expected_web="$checkout_real/apps/web"
    # Recheck the literal parent in the deletion subshell to close the symlink-swap race.
    if ! (cd -P "$web_dir" >/dev/null 2>&1 && [ "$(/bin/pwd -P)" = "$expected_web" ] && [ ! -L .next ] && rm -rf ./.next); then
      if [ -L "$candidate" ]; then record_candidate "$candidate" keep 'symlink' 0; return 0; fi
      if [ "$(canonical_dir "$web_dir" 2>/dev/null)" != "$expected_web" ]; then record_candidate "$candidate" keep 'changed before delete' 0; return 0; fi
      die "could not remove candidate: $candidate"
    fi
    action=delete
    reason='unused build output'
    RECLAIMED=$((RECLAIMED + bytes))
  fi
  record_candidate "$candidate" "$action" "$reason" "$bytes"
}

shopt -s nullglob
for candidate in "$WT_DIR"/*/apps/web/.next; do scan_candidate "$candidate" worktree; done
shopt -u nullglob
scan_candidate "$MAIN_DIR/apps/web/.next" main
SCRIPT_ROOT_ID="$(file_identity "$SCRIPT_ROOT")" || die "could not identify script checkout: $SCRIPT_ROOT"
if [ "$SCRIPT_ROOT_ID" != "$MAIN_ID" ]; then scan_candidate "$SCRIPT_ROOT/apps/web/.next" script; fi

bash "$SCRIPT_DIR/wt-prune.sh" --dry-run > "$TMP_ROOT/wt-prune.txt" || die 'wt-prune dry-run failed'
git -C "$MAIN_DIR" worktree list --porcelain > "$TMP_ROOT/worktrees.txt" || die 'could not list worktrees'
/usr/bin/python3 - "$MAIN_DIR" "$TMP_ROOT/worktrees.txt" "$TMP_ROOT/leftovers.txt" <<'PY'
import os, sys
root = os.path.realpath(sys.argv[1])
paths = []
for line in open(sys.argv[2], encoding="utf-8"):
    if line.startswith("worktree "):
        path = line[len("worktree "):].rstrip("\n")
        if os.path.realpath(path) != root:
            paths.append(path)
with open(sys.argv[3], "w", encoding="utf-8") as stream:
    for path in paths:
        stream.write(path + "\n")
PY
bash "$SCRIPT_DIR/footprint.sh" --json > "$TMP_ROOT/after.json" || die 'could not measure AYC footprint after cleanup'
/usr/bin/python3 - "$TMP_ROOT/after.json" > "$TMP_ROOT/table.txt" <<'PY' || die 'could not format AYC footprint from measurement'
import datetime, json, sys
with open(sys.argv[1], encoding="utf-8") as stream: data = json.load(stream)
when = datetime.datetime.fromisoformat(data["generated_at"]).astimezone()
print("AYC disk footprint — " + when.strftime("%Y-%m-%d %H:%M:%S %Z"))
print(f"{'Target':24} {'Path':48} {'Shown GB':>10} {'Real GB':>10} {'Files':>10}  Status")
for item in data["targets"]:
    status = "missing" if not item["exists"] else (f"{item['skipped']} skipped" if item["skipped"] else "")
    print(f"{item['label']:24} {item['path']:48} {item['shown_bytes'] / 1_000_000_000:10.2f} {item['real_bytes'] / 1_000_000_000:10.2f} {item['files']:10d}  {status}")
print(f"{'total':24} {'':48} {data['total_shown_bytes'] / 1_000_000_000:10.2f} {data['total_real_bytes'] / 1_000_000_000:10.2f}")
disk = data["disk"]
print(f"Disk: {disk['path']} — {disk['size_bytes'] / 1_000_000_000:.2f} GB volume, {disk['free_bytes'] / 1_000_000_000:.2f} GB free")
PY

ASSEMBLY_ARGS=("$TMP_ROOT/candidates.json")
for i in "${!CANDIDATE_PATHS[@]}"; do
  ASSEMBLY_ARGS+=("${CANDIDATE_PATHS[$i]}" "${CANDIDATE_ACTIONS[$i]}" "${CANDIDATE_REASONS[$i]}" "${CANDIDATE_BYTES[$i]}")
done
/usr/bin/python3 - "$TMP_ROOT/candidates.json" "${ASSEMBLY_ARGS[@]:1}" <<'PY'
import json, sys
out = sys.argv[1]
args = sys.argv[2:]
items = []
for index in range(0, len(args), 4):
    path, action, reason, real_bytes = args[index:index + 4]
    items.append({"path": path, "action": action, "reason": reason, "real_bytes": int(real_bytes)})
with open(out, "w", encoding="utf-8") as stream:
    json.dump(items, stream)
PY

TEXT_MODE="$([ "$JSON" -eq 1 ] && printf json || printf text)"
if /usr/bin/python3 - "$TEXT_MODE" "$TMP_ROOT/before.json" "$TMP_ROOT/after.json" "$TMP_ROOT/candidates.json" "$TMP_ROOT/wt-prune.txt" "$TMP_ROOT/leftovers.txt" "$RECLAIMED" "$AYC_BUDGET_REAL_GB" "$AYC_BUDGET_FREE_GB" "$AYC_BUDGET_SHOWN_GB" "$FAIL_ON_LEFTOVERS" "$TMP_ROOT/table.txt" "$TMP_ROOT/exit-code" "$TMP_ROOT/notify-line" <<'PY'
import json, sys
mode, before_file, after_file, candidates_file, prune_file, leftovers_file, reclaimed_s, real_s, free_s, shown_s, fail_left_s, table_file, exit_file, notify_file = sys.argv[1:]
with open(before_file, encoding="utf-8") as f: before = json.load(f)
with open(after_file, encoding="utf-8") as f: after = json.load(f)
with open(candidates_file, encoding="utf-8") as f: candidates = json.load(f)
with open(prune_file, encoding="utf-8") as f: prune = f.read().splitlines()
with open(leftovers_file, encoding="utf-8") as f: leftovers = f.read().splitlines()
real_gb, free_gb, shown_gb = map(float, (real_s, free_s, shown_s))
reclaimed = int(reclaimed_s)
free_change = after["disk"]["free_bytes"] - before["disk"]["free_bytes"]
blocks, warnings = [], []
if after["total_real_bytes"] > real_gb * 1_000_000_000:
    blocks.append(f"BLOCK: real usage {after['total_real_bytes'] / 1e9:.2f} GB exceeds {real_gb:g} GB budget")
if after["disk"]["free_bytes"] < free_gb * 1_000_000_000:
    blocks.append(f"BLOCK: free space {after['disk']['free_bytes'] / 1e9:.2f} GB is below {free_gb:g} GB budget")
if after["total_shown_bytes"] > shown_gb * 1_000_000_000:
    warnings.append(f"WARN: shown usage {after['total_shown_bytes'] / 1e9:.2f} GB exceeds {shown_gb:g} GB budget")
exit_code = 2 if blocks else (3 if fail_left_s == "1" and leftovers else 0)
leftover_line = f"LEFTOVERS: {len(leftovers)} worker worktree(s) remain"
result = "blocked" if blocks else ("leftovers" if leftovers else "ok")
messages = ([leftover_line] + blocks + warnings) if exit_code == 3 else blocks + warnings
with open(exit_file, "w", encoding="utf-8") as f: f.write(str(exit_code))
with open(notify_file, "w", encoding="utf-8") as f: f.write(messages[0] if messages else "")
if mode == "json":
    print(json.dumps({"before": before, "after": after, "candidates": candidates, "wt_prune": prune, "leftovers": leftovers, "reclaimed_real_bytes": reclaimed, "free_change_bytes": free_change, "budget": {"real_gb": real_gb, "free_gb": free_gb, "shown_gb": shown_gb, "blocks": blocks, "warnings": warnings}, "exit_code": exit_code}))
else:
    print("AYC footprint guard")
    with open(table_file, encoding="utf-8") as f: print(f.read(), end="")
    for item in candidates:
        action = item["action"]
        path = item["path"]
        if action == "delete": print(f"delete {path}: {item['real_bytes'] / 1e9:.2f} GB")
        elif action == "would-delete": print(f"[dry-run] delete {path}: {item['real_bytes'] / 1e9:.2f} GB")
        elif action == "unused": print(f"unused {path}")
        else: print(f"keep {path}: {item['reason']}")
    print("wt-prune:")
    for line in prune: print(f"  {line}")
    print(f"leftovers: {len(leftovers)}")
    print(f"reclaimed: {reclaimed / 1e9:.2f} GB real, free space change: {free_change / 1e9:+.2f} GB")
    for message in blocks + warnings: print(message)
    if exit_code == 3: print(leftover_line)
    print(f"Result: {result}")
PY
then :; else die 'could not assemble footprint guard report'; fi

EXIT_CODE="$(cat "$TMP_ROOT/exit-code")"
if [ "$NOTIFY" -eq 1 ] && [ "$EXIT_CODE" -ne 0 ]; then
  notify_line="$(cat "$TMP_ROOT/notify-line")"
  if [ -n "$notify_line" ]; then
    osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "AYC footprint guard"' -e 'end run' -- "$notify_line" >/dev/null 2>&1 || true
  fi
fi
exit "$EXIT_CODE"
