#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
. "$SCRIPT_DIR/lib.sh"
clear_git_env
ROOT="$(canonical_dir "$(repo_root)")" || die 'could not resolve main checkout'
COMMON_DIR="$(git -C "$ROOT" rev-parse --git-common-dir 2>/dev/null)" || die 'round.sh runs from the main checkout; could not resolve the git common directory'
case "$COMMON_DIR" in /*) ;; *) COMMON_DIR="$ROOT/$COMMON_DIR" ;; esac
COMMON_DIR="$(canonical_dir "$COMMON_DIR")" || die 'round.sh runs from the main checkout; could not resolve the git common directory'
ROOT_GIT_DIR="$(canonical_dir "$ROOT/.git")" || die 'round.sh runs from the main checkout; .git must be a directory'
[ "$COMMON_DIR" = "$ROOT_GIT_DIR" ] || die 'round.sh runs from the main checkout, not a linked worktree'
refuse_replace_refs "$ROOT" "$COMMON_DIR"
export AYC_MAIN_DIR="$ROOT"

usage() {
  cat <<'USAGE'
Usage:
  bash scripts/round.sh open <round>
  bash scripts/round.sh worker <round> <name> (--content | --code) [--base <ref>] -- <command> [args...]
  bash scripts/round.sh close <round> [--base <ref>]
  bash scripts/round.sh status <round>

Rounds use YYYY-MM-DD-slug names; worker names use lowercase letters, digits,
and hyphens. Worktrees are created only by worker and removed by wt-prune
during close. A SIGKILL of round.sh itself skips worker cleanup; close catches
the leftover apps/web/.next directory.

Content workers run the provided validation command with: sh -c "$AYC_CONTENT_CHECK".

Exit codes: open returns 0 when accepted, 2 when over budget, or 3 when
worktrees remain; refusals create nothing. Worker returns the worker command
status. Close returns 4 when worktrees remain, otherwise 2 when the guard
blocks on budget, otherwise 0. Status returns 0 for a valid round name,
including unknown rounds, and 1 for invalid input.
USAGE
}

valid_round() { [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]+$ ]]; }
valid_name() { [[ "$1" =~ ^[a-z0-9-]+$ ]]; }

if [ "$#" -eq 1 ] && { [ "$1" = -h ] || [ "$1" = --help ]; }; then usage; exit 0; fi
[ "$#" -ge 2 ] || { usage >&2; exit 1; }
ACTION="$1"
ROUND="$2"
valid_round "$ROUND" || die "invalid round name: $ROUND (expected YYYY-MM-DD-slug)"
case "$ACTION" in open|worker|close|status) ;; *) usage >&2; die "unknown command: $ACTION" ;; esac

WT_DIR_INPUT="${AYC_WT_DIR:-$HOME/Projects/ayc-wt}"
canonical_future_dir() {
  local path="$1" suffix='' parent resolved
  while [ ! -d "$path" ]; do
    [ "$path" != / ] || return 1
    suffix="/$(basename "$path")$suffix"
    parent="$(dirname "$path")"
    [ "$parent" != "$path" ] || return 1
    path="$parent"
  done
  resolved="$(canonical_dir "$path")" || return 1
  printf '%s%s\n' "$resolved" "$suffix"
}
WT_DIR="$(canonical_future_dir "$WT_DIR_INPUT")" || die "could not resolve worktree directory: $WT_DIR_INPUT"
[ "$WT_DIR" != / ] || die 'AYC_WT_DIR must not resolve to /'

DEPLOY_DIRS=()
DEPLOY_IDS=()
add_protected_deploy() {
  local path="$1" resolved identity existing_id
  resolved="$(canonical_dir "$path")" || die "could not resolve protected deploy directory: $path"
  identity="$(file_identity "$resolved")" || die "could not identify protected deploy directory: $path"
  if [ "${#DEPLOY_IDS[@]}" -gt 0 ]; then
    for existing_id in "${DEPLOY_IDS[@]}"; do [ "$existing_id" != "$identity" ] || return 0; done
  fi
  DEPLOY_DIRS[${#DEPLOY_DIRS[@]}]="$resolved"
  DEPLOY_IDS[${#DEPLOY_IDS[@]}]="$identity"
}
PROTECTED_DEPLOYS="$(protected_deploy_roots)" || die 'could not list protected deploy directories'
while IFS= read -r deploy_path; do
  [ -n "$deploy_path" ] && add_protected_deploy "$deploy_path"
done <<EOF
$PROTECTED_DEPLOYS
EOF
if [ "${AYC_DEPLOY_DIR+x}" = x ]; then
  [ -d "$AYC_DEPLOY_DIR" ] || die "AYC_DEPLOY_DIR does not exist: $AYC_DEPLOY_DIR"
  add_protected_deploy "$AYC_DEPLOY_DIR"
fi
ROOT_ID="$(file_identity "$ROOT")" || die "could not identify main checkout: $ROOT"
assert_not_deploy() {
  local candidate="$1" description="$2" deploy_id
  [ "${#DEPLOY_IDS[@]}" -gt 0 ] || return 0
  for deploy_id in "${DEPLOY_IDS[@]}"; do
    if path_is_inside_identity "$candidate" "$deploy_id"; then
      die "$description is inside a protected deploy directory: $candidate"
    fi
  done
}
assert_not_deploy "$ROOT" 'main checkout'
assert_not_deploy "$WT_DIR" 'AYC_WT_DIR'
path_is_inside_identity "$WT_DIR" "$ROOT_ID" && die "AYC_WT_DIR resolves inside the main checkout: $WT_DIR"

RUN_DIR="$ROOT/.runs/$ROUND"
HANDOFF_DIR="$ROOT/docs/handoff/rounds/$ROUND"
timestamp() {
  /usr/bin/python3 -c 'import datetime; print(datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="microseconds"))'
}

close_blocks_worker() {
  [ -e "$RUN_DIR/close.json" ] || return 1
  [ -r "$RUN_DIR/close.json" ] && [ -r "$RUN_DIR/round.json" ] || return 0
  /usr/bin/python3 - "$RUN_DIR/round.json" "$RUN_DIR/close.json" <<'PY'
import datetime, json, sys
try:
    with open(sys.argv[1], encoding="utf-8") as stream: opened = json.load(stream)["time"]
    with open(sys.argv[2], encoding="utf-8") as stream: closed = json.load(stream)["time"]
    opened = datetime.datetime.fromisoformat(opened.replace("Z", "+00:00"))
    closed = datetime.datetime.fromisoformat(closed.replace("Z", "+00:00"))
except Exception:
    raise SystemExit(2)
raise SystemExit(0 if closed > opened else 1)
PY
  CLOSE_PARSE_STATUS=$?
  [ "$CLOSE_PARSE_STATUS" -eq 1 ] && return 1
  return 0
}

round_worktrees() {
  local entry_path='' entry_branch='' line list_file
  list_file="$(mktemp "${TMPDIR:-/tmp}/ayc-round-worktrees.XXXXXX")" || die 'could not create worktree list file'
  if ! git -C "$ROOT" worktree list --porcelain > "$list_file"; then
    rm -f "$list_file"
    die 'could not list git worktrees'
  fi
  emit_round_entry() {
    case "$entry_branch" in
      "refs/heads/$ROUND/"*) printf '%s\t%s\n' "$entry_branch" "$entry_path" ;;
    esac
    entry_path=''
    entry_branch=''
  }
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      'worktree '*) [ -z "$entry_path" ] || emit_round_entry; entry_path="${line#worktree }" ;;
      'branch '*) entry_branch="${line#branch }" ;;
      '') emit_round_entry ;;
    esac
  done < "$list_file"
  [ -z "$entry_path" ] || emit_round_entry
  rm -f "$list_file"
}

cleanup_next_if_safe() {
  local worktree="$1" name="$2" expected="$WT_DIR/$ROUND-$2" next_path web_dir expected_web web_real
  next_path="$worktree/apps/web/.next"
  [ -d "$next_path" ] || [ -L "$next_path" ] || return 0
  if [ "$worktree" != "$expected" ]; then
    printf 'kept %s: unexpected path\n' "$next_path"
    return 0
  fi
  if [ -L "$worktree" ] || [ -L "$worktree/apps" ] || [ -L "$worktree/apps/web" ]; then
    printf 'kept %s: symlinked path\n' "$next_path"
    return 0
  fi
  if [ -L "$next_path" ]; then
    printf 'kept %s: symlinked path\n' "$next_path"
    return 0
  fi
  web_dir="$worktree/apps/web"
  expected_web="$expected/apps/web"
  web_real="$(canonical_dir "$web_dir")" || web_real=''
  if [ "$web_real" != "$expected_web" ]; then
    printf 'kept %s: unexpected path\n' "$next_path"
    return 0
  fi
  assert_not_deploy "$worktree" 'round worktree to clean'
  if (cd -P "$web_dir" >/dev/null 2>&1 && [ "$(/bin/pwd -P)" = "$expected_web" ] && [ ! -L .next ] && rm -rf ./.next); then
    :
  else
    if [ -L "$next_path" ]; then
      printf 'kept %s: symlinked path\n' "$next_path"
    elif [ "$(canonical_dir "$web_dir" 2>/dev/null)" != "$expected_web" ]; then
      printf 'kept %s: unexpected path\n' "$next_path"
    else
      die "could not remove round output: $next_path"
    fi
  fi
}

worker_group_live() {
  local pgid="$1"
  [[ "$pgid" =~ ^[0-9]+$ ]] || return 1
  if command -v pgrep >/dev/null 2>&1 && pgrep -g "$pgid" >/dev/null 2>&1; then return 0; fi
  # Some managed macOS sessions deny pgrep's process-table query; kill -0 is the fallback.
  kill -0 -- -"$pgid" >/dev/null 2>&1
}

stop_worker_group() {
  local pid="$1" pgid="$2" seconds=0
  [ -n "$pgid" ] || return 0
  kill -TERM -- -"$pgid" >/dev/null 2>&1 || true
  while [ "$seconds" -lt 10 ] && worker_group_live "$pgid"; do
    sleep 1
    seconds=$((seconds + 1))
  done
  if worker_group_live "$pgid"; then
    kill -KILL -- -"$pgid" >/dev/null 2>&1 || true
    seconds=0
    while [ "$seconds" -lt 2 ] && worker_group_live "$pgid"; do
      sleep 1
      seconds=$((seconds + 1))
    done
  fi
  if [ -n "$pid" ]; then set +e; { wait "$pid"; } 2>/dev/null; set -e; fi
}

worker_pgid_for_pid() {
  # With job control enabled, Bash makes the async job leader its process-group leader.
  printf '%s\n' "$1"
}

worktree_is_under_wt_dir() {
  local path="$1" resolved
  resolved="$(canonical_future_dir "$path")" || return 1
  case "$resolved/" in "$WT_DIR/"*) return 0 ;; esac
  return 1
}

clean_round_next() {
  local branch worktree name expected pgid_file pgid_value resolved_worktree
  LIVE_BRANCHES=()
  LIVE_NAMES=()
  LIVE_PGIDS=()
  while IFS=$'\t' read -r branch worktree; do
    [ -n "$worktree" ] || continue
    assert_not_deploy "$worktree" 'round worktree to clean'
    if ! worktree_is_under_wt_dir "$worktree"; then
      continue
    fi
    [ -d "$worktree" ] || continue
    name="${branch#refs/heads/$ROUND/}"
    valid_name "$name" || continue
    expected="$WT_DIR/$ROUND-$name"
    resolved_worktree="$(canonical_future_dir "$worktree")" || { printf 'kept %s: unexpected path\n' "$worktree"; continue; }
    [ "$resolved_worktree" = "$expected" ] || { printf 'kept %s: unexpected path\n' "$worktree"; continue; }
    pgid_file="$RUN_DIR/$name.pgid"
    if [ -f "$pgid_file" ] && [ ! -f "$RUN_DIR/$name.status" ]; then
      pgid_value="$(cat "$pgid_file")"
      if worker_group_live "$pgid_value"; then
        printf 'worker %s still running (pgid %s)\n' "$name" "$pgid_value"
        LIVE_BRANCHES[${#LIVE_BRANCHES[@]}]="$ROUND/$name"
        LIVE_NAMES[${#LIVE_NAMES[@]}]="$name"
        LIVE_PGIDS[${#LIVE_PGIDS[@]}]="$pgid_value"
        continue
      fi
    fi
    if ! cwd_in_use "$worktree"; then
      cleanup_next_if_safe "$expected" "$name"
    fi
  done <<EOF
$ROUND_WORKTREE_LIST
EOF
}

prune_round() {
  local live_branch
  TMP_PRUNE="$(mktemp "${TMPDIR:-/tmp}/ayc-round-prune.XXXXXX")" || die 'could not create prune report file'
  TMP_GUARD="$(mktemp "${TMPDIR:-/tmp}/ayc-round-guard.XXXXXX")" || die 'could not create guard report file'
  TMP_GUARD_ERR="$(mktemp "${TMPDIR:-/tmp}/ayc-round-guard-err.XXXXXX")" || die 'could not create guard error file'
  trap 'rm -f "$TMP_PRUNE" "$TMP_GUARD" "$TMP_GUARD_ERR"' EXIT
  PRUNE_ARGS=(--base "$BASE_OID" --under "$WT_DIR" --branch-prefix "$ROUND/")
  if [ "${#LIVE_BRANCHES[@]}" -gt 0 ]; then
    for live_branch in "${LIVE_BRANCHES[@]}"; do PRUNE_ARGS+=(--keep-branch "$live_branch"); done
  fi
  if ! AYC_PRUNE_BASE_REF="$BASE" bash "$SCRIPT_DIR/wt-prune.sh" "${PRUNE_ARGS[@]}" > "$TMP_PRUNE" 2>&1; then
    cat "$TMP_PRUNE"
    die 'wt-prune failed during close'
  fi
  cat "$TMP_PRUNE"
  ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees after prune'
  set +e
  bash "$SCRIPT_DIR/footprint-guard.sh" --report-only --json > "$TMP_GUARD" 2> "$TMP_GUARD_ERR"
  GUARD_STATUS=$?
  set -e
  [ ! -s "$TMP_GUARD_ERR" ] || cat "$TMP_GUARD_ERR" >&2
  if [ "$GUARD_STATUS" -ne 0 ] && [ "$GUARD_STATUS" -ne 2 ]; then
    tail -n 20 "$TMP_GUARD"
    die "footprint guard failed during close (exit $GUARD_STATUS)"
  elif [ "$GUARD_STATUS" -eq 2 ]; then
    tail -n 20 "$TMP_GUARD"
  else
    cat "$TMP_GUARD"
  fi
}

report_kept() {
  local branch worktree reason prune_line live_index
  KEPT_PATHS=()
  KEPT_REASONS=()
  while IFS=$'\t' read -r branch worktree; do
    [ -n "$worktree" ] || continue
    reason='reason unavailable'
    if ! worktree_is_under_wt_dir "$worktree"; then
      reason='outside AYC_WT_DIR'
    else
      while IFS= read -r prune_line; do
        case "$prune_line" in
          "keep $worktree: "*) reason="${prune_line#keep $worktree: }" ;;
          "prune $worktree: "*) reason="${prune_line#prune $worktree: }" ;;
        esac
      done < "$TMP_PRUNE"
    fi
    if [ "${#LIVE_BRANCHES[@]}" -gt 0 ]; then
      for live_index in "${!LIVE_BRANCHES[@]}"; do
        if [ "${LIVE_BRANCHES[$live_index]}" = "${branch#refs/heads/}" ]; then
          reason="worker still running (pgid ${LIVE_PGIDS[$live_index]})"
        fi
      done
    fi
    KEPT_PATHS[${#KEPT_PATHS[@]}]="$worktree"
    KEPT_REASONS[${#KEPT_REASONS[@]}]="$reason"
    printf 'kept %s: %s\n' "$worktree" "$reason"
  done <<EOF
$ROUND_WORKTREE_LIST
EOF
}

write_close_json() {
  local kept_count="$1" timestamp_value="$2" index
  local args=("$kept_count")
  for ((index = 0; index < kept_count; index++)); do args+=("${KEPT_PATHS[$index]}"); done
  args+=(--)
  for ((index = 0; index < kept_count; index++)); do args+=("${KEPT_REASONS[$index]}"); done
  /usr/bin/python3 - "$TMP_GUARD" "$RUN_DIR/close.json" "$timestamp_value" "${args[@]}" <<'PY'
import json, sys
try:
    report_path, output_path, timestamp, count = sys.argv[1:5]
    count = int(count)
    paths = sys.argv[5:5 + count]
    separator = 5 + count
    if sys.argv[separator] != "--": raise ValueError("invalid kept-worktree arguments")
    reasons = sys.argv[separator + 1:]
    with open(report_path, encoding="utf-8") as source: report = json.load(source)
    blocks = report["budget"]["blocks"]
    if not isinstance(blocks, list): raise ValueError("blocks is not a list")
    after = report["after"]
    kept = [{"path": path, "reason": reason} for path, reason in zip(paths, reasons)]
    with open(output_path, "w", encoding="utf-8") as target:
        json.dump({"time": timestamp, "kept_worktrees": kept,
                   "measurement": {"real_bytes": after["total_real_bytes"],
                                   "shown_bytes": after["total_shown_bytes"],
                                   "free_bytes": after["disk"]["free_bytes"]}}, target, indent=2)
        target.write("\n")
    for block in blocks: print(block)
except Exception:
    raise SystemExit(1)
PY
}

case "$ACTION" in
  open)
    [ "$#" -eq 2 ] || { usage >&2; exit 1; }
    if [ -f "$RUN_DIR/round.json" ]; then
      EXISTING_ROUND_WORKTREES="$(round_worktrees)" || die 'could not list round worktrees'
      [ -z "$EXISTING_ROUND_WORKTREES" ] || die "round already has worktrees: $ROUND"
    fi
    TMP_FILE="$(mktemp "${TMPDIR:-/tmp}/ayc-round-open.XXXXXX")" || die 'could not create temporary report file'
    TMP_ERR="$(mktemp "${TMPDIR:-/tmp}/ayc-round-open-err.XXXXXX")" || die 'could not create temporary error file'
    cleanup_tmp() { rm -f "$TMP_FILE" "$TMP_ERR"; }
    trap cleanup_tmp EXIT
    set +e
    bash "$SCRIPT_DIR/footprint-guard.sh" --fail-on-leftovers --json > "$TMP_FILE" 2> "$TMP_ERR"
    GUARD_STATUS=$?
    set -e
    if [ "$GUARD_STATUS" -ne 0 ]; then
      tail -n 20 "$TMP_FILE"
      [ ! -s "$TMP_ERR" ] || tail -n 20 "$TMP_ERR" >&2
      case "$GUARD_STATUS" in 2) CAUSE='over budget' ;; 3) CAUSE='leftover worktrees' ;; *) CAUSE='footprint guard failed' ;; esac
      printf 'round open refused: %s\n' "$CAUSE" >&2
      exit "$GUARD_STATUS"
    fi
    [ ! -s "$TMP_ERR" ] || cat "$TMP_ERR" >&2
    cat "$TMP_FILE"
    BASE_COMMIT="$(git -C "$ROOT" rev-parse --verify --quiet 'refs/heads/main^{commit}')" || die 'main does not resolve to a commit'
    mkdir -p "$RUN_DIR" "$HANDOFF_DIR"
    NOW="$(timestamp)"
    /usr/bin/python3 - "$TMP_FILE" "$RUN_DIR/round.json" "$ROUND" "$BASE_COMMIT" "$NOW" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as source:
    report = json.load(source)
after = report["after"]
with open(sys.argv[2], "w", encoding="utf-8") as target:
    json.dump({"round": sys.argv[3], "base_commit": sys.argv[4], "time": sys.argv[5],
               "measurement": {"real_bytes": after["total_real_bytes"],
                               "shown_bytes": after["total_shown_bytes"],
                               "free_bytes": after["disk"]["free_bytes"]}}, target, indent=2)
    target.write("\n")
PY
    [ ! -f "$RUN_DIR/close.json" ] || rm -f "$RUN_DIR/close.json"
    printf 'round %s open\n' "$ROUND"
    ;;

  worker)
    [ "$#" -ge 5 ] || { usage >&2; exit 1; }
    NAME="$3"
    valid_name "$NAME" || die "invalid worker name: $NAME (expected lowercase letters, digits, and hyphens)"
    [ -f "$RUN_DIR/round.json" ] || die "round is not open: $ROUND"
    if close_blocks_worker; then
      die "round is closed: $ROUND; run open again before starting a worker"
    fi
    shift 3
    KIND=''
    BASE='refs/heads/main'
    BASE_EXPLICIT=0
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --content) [ -z "$KIND" ] || die 'choose exactly one worker kind'; KIND=content; shift ;;
        --code) [ -z "$KIND" ] || die 'choose exactly one worker kind'; KIND=code; shift ;;
        --base) [ "$#" -ge 2 ] || die '--base requires a ref'; BASE="$2"; BASE_EXPLICIT=1; shift 2 ;;
        --) shift; break ;;
        *) die "unknown worker option: $1" ;;
      esac
    done
    [ -n "$KIND" ] || die 'worker requires --content or --code'
    [ "$#" -gt 0 ] || die 'worker requires a command after --'
    resolve_round_base "$BASE" "$BASE_EXPLICIT"
    BRANCH="$ROUND/$NAME"
    WORKTREE="$WT_DIR/$ROUND-$NAME"
    OUTPUT="$ROOT/docs/handoff/rounds/$ROUND/$NAME.md"
    LOG="$RUN_DIR/$NAME.log"
    STATUS_FILE="$RUN_DIR/$NAME.status"
    PGID_FILE="$RUN_DIR/$NAME.pgid"
    [ ! -e "$STATUS_FILE" ] && [ ! -e "$PGID_FILE" ] || die "worker name already used: $NAME"
    assert_not_deploy "$WORKTREE" 'round worktree to create'
    if git -C "$ROOT" show-ref --verify --quiet "refs/heads/$BRANCH"; then die "branch already exists: $BRANCH"; fi
    [ ! -e "$WORKTREE" ] || die "worktree path already exists: $WORKTREE"
    mkdir -p "$WT_DIR" "$HANDOFF_DIR" "$RUN_DIR"
    git -C "$ROOT" worktree add -b "$BRANCH" "$WORKTREE" "$BASE_OID"
    START_TIME="$(timestamp)"
    WORKER_EXIT=0
    WORKER_PID=''
    WORKER_PGID=''
    WORKER_FINALIZED=0
    printf -v CONTENT_CHECK 'node --import %q %q --root %q' \
      "$ROOT/packages/content/node_modules/tsx/dist/esm/index.mjs" \
      "$ROOT/packages/content/bin/content-check.ts" \
      "$WORKTREE/packages/content"
    export AYC_ROUND="$ROUND" AYC_WORKER="$NAME" AYC_WORKTREE="$WORKTREE" AYC_MAIN_ROOT="$ROOT"
    export AYC_WORKER_OUT="$OUTPUT" AYC_WORKER_KIND="$KIND" AYC_CONTENT_CHECK="$CONTENT_CHECK"
    finalize_worker() {
      [ "$WORKER_FINALIZED" -eq 0 ] || return 0
      WORKER_FINALIZED=1
      trap '' INT TERM HUP
      cleanup_next_if_safe "$WORKTREE" "$NAME"
      if [ ! -e "$OUTPUT" ]; then
        printf 'Worker exited with status %s and produced no output.\n' "$WORKER_EXIT" > "$OUTPUT"
      fi
      END_TIME="$(timestamp)"
      printf 'exit_status=%s\nstart=%s\nend=%s\nworktree=%s\n' "$WORKER_EXIT" "$START_TIME" "$END_TIME" "$WORKTREE" > "$STATUS_FILE"
      rm -f "$PGID_FILE"
      printf 'worker %s exit %s, output %s\n' "$NAME" "$WORKER_EXIT" "$OUTPUT"
    }
    on_signal() {
      WORKER_EXIT="$1"
      trap '' INT TERM HUP
      if [ -n "$WORKER_PID" ]; then
        SIGNAL_PID="$WORKER_PID"
        SIGNAL_PGID="$WORKER_PGID"
        WORKER_PID=''
        WORKER_PGID=''
        stop_worker_group "$SIGNAL_PID" "$SIGNAL_PGID"
      fi
      finalize_worker
      exit "$WORKER_EXIT"
    }
    launch_worker_process() {
      set -m
      (cd "$WORKTREE" && "$@") < /dev/null >> "$LOG" 2>&1 &
      WORKER_PID=$!
      set +m
      WORKER_PGID="$(worker_pgid_for_pid "$WORKER_PID")" || WORKER_PGID=''
      if ! [[ "$WORKER_PGID" =~ ^[0-9]+$ ]]; then
        kill -TERM -- -"$WORKER_PID" >/dev/null 2>&1 || true
        die 'could not determine worker process group'
      fi
      printf '%s\n' "$WORKER_PGID" > "$PGID_FILE"
    }
    trap 'on_signal 130' INT
    trap 'on_signal 143' TERM
    trap 'on_signal 129' HUP
    if [ "$KIND" = code ]; then
      launch_worker_process pnpm install --frozen-lockfile --offline
      set +e
      { wait "$WORKER_PID"; } 2>/dev/null
      WORKER_EXIT=$?
      set -e
      COMPLETED_WORKER_PID="$WORKER_PID"
      COMPLETED_WORKER_PGID="$WORKER_PGID"
      stop_worker_group "$COMPLETED_WORKER_PID" "$COMPLETED_WORKER_PGID"
      WORKER_PID=''
      WORKER_PGID=''
    fi
    if [ "$WORKER_EXIT" -eq 0 ]; then
      launch_worker_process "$@"
      set +e
      { wait "$WORKER_PID"; } 2>/dev/null
      WORKER_EXIT=$?
      set -e
      COMPLETED_WORKER_PID="$WORKER_PID"
      COMPLETED_WORKER_PGID="$WORKER_PGID"
      stop_worker_group "$COMPLETED_WORKER_PID" "$COMPLETED_WORKER_PGID"
      WORKER_PID=''
      WORKER_PGID=''
    fi
    trap '' INT TERM HUP
    finalize_worker
    exit "$WORKER_EXIT"
    ;;

  close)
    [ "$#" -le 4 ] || { usage >&2; exit 1; }
    BASE='refs/heads/main'
    BASE_EXPLICIT=0
    if [ "$#" -gt 2 ]; then [ "$3" = --base ] && [ "$#" -eq 4 ] || { usage >&2; exit 1; }; BASE="$4"; BASE_EXPLICIT=1; fi
    [ -f "$RUN_DIR/round.json" ] || die 'round was never opened'
    resolve_round_base "$BASE" "$BASE_EXPLICIT"
    ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees'
    clean_round_next
    prune_round
    report_kept
    NOW="$(timestamp)"
    KEPT_COUNT="${#KEPT_PATHS[@]}"
    if ! write_close_json "$KEPT_COUNT" "$NOW"; then
      die 'could not record close report from footprint guard measurement'
    fi
    printf 'round %s closed, kept %s\n' "$ROUND" "$KEPT_COUNT"
    if [ "$KEPT_COUNT" -gt 0 ]; then exit 4; fi
    if [ "$GUARD_STATUS" -eq 2 ]; then exit 2; fi
    ;;

  status)
    [ "$#" -eq 2 ] || { usage >&2; exit 1; }
    ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees'
    if [ -f "$RUN_DIR/round.json" ]; then printf 'round.json: present\n'; else printf 'round.json: absent\n'; fi
    if [ -f "$RUN_DIR/close.json" ]; then printf 'close.json: present\n'; else printf 'close.json: absent\n'; fi
    FOUND=0
    while IFS=$'\t' read -r BRANCH WORKTREE; do
      [ -n "$WORKTREE" ] || continue
      FOUND=1
      printf 'worktree: %s\n' "$WORKTREE"
    done <<EOF
$ROUND_WORKTREE_LIST
EOF
    [ "$FOUND" -eq 1 ] || printf 'worktrees: none\n'
    shopt -s nullglob
    STATUS_FILES=("$RUN_DIR"/*.status)
    shopt -u nullglob
    if [ "${#STATUS_FILES[@]}" -gt 0 ]; then
      for STATUS_FILE in "${STATUS_FILES[@]}"; do
        printf 'worker status %s:\n' "$(basename "$STATUS_FILE" .status)"
        cat "$STATUS_FILE"
      done
    else
      printf 'worker statuses: none\n'
    fi
    shopt -s nullglob
    PGID_FILES=("$RUN_DIR"/*.pgid)
    shopt -u nullglob
    if [ "${#PGID_FILES[@]}" -gt 0 ]; then
      for PGID_FILE in "${PGID_FILES[@]}"; do
        [ ! -f "${PGID_FILE%.pgid}.status" ] || continue
        PGID_VALUE="$(cat "$PGID_FILE")"
        if worker_group_live "$PGID_VALUE"; then
          printf 'worker %s still running (pgid %s)\n' "$(basename "$PGID_FILE" .pgid)" "$PGID_VALUE"
        fi
      done
    fi
    ;;
esac
