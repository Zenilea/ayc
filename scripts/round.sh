#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
. "$SCRIPT_DIR/lib.sh"
ROOT="$(repo_root)"
ROOT="$(cd -P "$ROOT" >/dev/null 2>&1 && pwd -P)" || die 'could not resolve main checkout'
COMMON_DIR="$(git -C "$ROOT" rev-parse --git-common-dir 2>/dev/null)" || die 'round.sh runs from the main checkout; could not resolve the git common directory'
case "$COMMON_DIR" in /*) ;; *) COMMON_DIR="$ROOT/$COMMON_DIR" ;; esac
COMMON_DIR="$(cd -P "$COMMON_DIR" >/dev/null 2>&1 && pwd -P)" || die 'round.sh runs from the main checkout; could not resolve the git common directory'
ROOT_GIT_DIR="$(cd -P "$ROOT/.git" >/dev/null 2>&1 && pwd -P)" || die 'round.sh runs from the main checkout; .git must be a directory'
[ "$COMMON_DIR" = "$ROOT_GIT_DIR" ] || die 'round.sh runs from the main checkout, not a linked worktree'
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
status. Close returns 0 when no round worktrees remain and 4 when any remain.
Status returns 0 for a valid round name, including unknown rounds, and 1 for
invalid input.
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
DEPLOY_DIR="${AYC_DEPLOY_DIR:-$HOME/Projects/ayc-deploy}"
WT_DIR="$(/usr/bin/python3 - "$WT_DIR_INPUT" <<'PY'
import os, sys
print(os.path.realpath(sys.argv[1]))
PY
)" || die "could not resolve worktree directory: $WT_DIR_INPUT"
DEPLOY_REAL="$(/usr/bin/python3 - "$DEPLOY_DIR" <<'PY'
import os, sys
print(os.path.realpath(sys.argv[1]))
PY
)" || die "could not resolve deploy directory: $DEPLOY_DIR"
case "$WT_DIR/" in "$DEPLOY_REAL/"|"$DEPLOY_REAL"/*) die "AYC_WT_DIR resolves inside the protected deploy directory: $WT_DIR" ;; esac
case "$WT_DIR/" in "$ROOT/"|"$ROOT"/*) die "AYC_WT_DIR resolves inside the main checkout: $WT_DIR" ;; esac
[ "$WT_DIR" != / ] || die 'AYC_WT_DIR must not resolve to /'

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
  local worktree="$1" name="$2" expected="$WT_DIR/$ROUND-$2" next_path web_real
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
  web_real="$(cd -P "$worktree/apps/web" >/dev/null 2>&1 && pwd -P)" || web_real=''
  if [ "$web_real" != "$expected/apps/web" ]; then
    printf 'kept %s: unexpected path\n' "$next_path"
    return 0
  fi
  rm -rf "$expected/apps/web/.next"
}

case "$ACTION" in
  open)
    [ "$#" -eq 2 ] || { usage >&2; exit 1; }
    TMP_FILE="$(mktemp "${TMPDIR:-/tmp}/ayc-round-open.XXXXXX")" || die 'could not create temporary report file'
    cleanup_tmp() { rm -f "$TMP_FILE"; }
    trap cleanup_tmp EXIT
    set +e
    bash "$SCRIPT_DIR/footprint-guard.sh" --fail-on-leftovers --json > "$TMP_FILE"
    GUARD_STATUS=$?
    set -e
    cat "$TMP_FILE"
    if [ "$GUARD_STATUS" -ne 0 ]; then
      case "$GUARD_STATUS" in 2) CAUSE='over budget' ;; 3) CAUSE='leftover worktrees' ;; *) CAUSE='footprint guard failed' ;; esac
      printf 'round open refused: %s\n' "$CAUSE" >&2
      exit "$GUARD_STATUS"
    fi
    ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees'
    if [ -f "$RUN_DIR/round.json" ] && [ -n "$ROUND_WORKTREE_LIST" ]; then
      die "round already has worktrees: $ROUND"
    fi
    BASE_COMMIT="$(git -C "$ROOT" rev-parse --verify 'main^{commit}')" || die 'main does not resolve to a commit'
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
    BASE='main'
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --content) [ -z "$KIND" ] || die 'choose exactly one worker kind'; KIND=content; shift ;;
        --code) [ -z "$KIND" ] || die 'choose exactly one worker kind'; KIND=code; shift ;;
        --base) [ "$#" -ge 2 ] || die '--base requires a ref'; BASE="$2"; shift 2 ;;
        --) shift; break ;;
        *) die "unknown worker option: $1" ;;
      esac
    done
    [ -n "$KIND" ] || die 'worker requires --content or --code'
    [ "$#" -gt 0 ] || die 'worker requires a command after --'
    git -C "$ROOT" rev-parse --verify "$BASE^{commit}" >/dev/null 2>&1 || die "base ref does not resolve to a commit: $BASE"
    BRANCH="$ROUND/$NAME"
    WORKTREE="$WT_DIR/$ROUND-$NAME"
    OUTPUT="$ROOT/docs/handoff/rounds/$ROUND/$NAME.md"
    LOG="$RUN_DIR/$NAME.log"
    STATUS_FILE="$RUN_DIR/$NAME.status"
    if git -C "$ROOT" show-ref --verify --quiet "refs/heads/$BRANCH"; then die "branch already exists: $BRANCH"; fi
    [ ! -e "$WORKTREE" ] || die "worktree path already exists: $WORKTREE"
    mkdir -p "$WT_DIR" "$HANDOFF_DIR" "$RUN_DIR"
    git -C "$ROOT" worktree add -b "$BRANCH" "$WORKTREE" "$BASE"
    START_TIME="$(timestamp)"
    WORKER_EXIT=0
    WORKER_PID=''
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
      printf 'worker %s exit %s, output %s\n' "$NAME" "$WORKER_EXIT" "$OUTPUT"
    }
    on_signal() {
      WORKER_EXIT="$1"
      trap '' INT TERM HUP
      if [ -n "$WORKER_PID" ]; then
        kill -TERM -- -"$WORKER_PID" >/dev/null 2>&1 || true
        set +e
        SIGNAL_WAIT=0
        while [ "$SIGNAL_WAIT" -lt 10 ] && kill -0 -- -"$WORKER_PID" >/dev/null 2>&1; do
          sleep 1
          SIGNAL_WAIT=$((SIGNAL_WAIT + 1))
        done
        kill -KILL -- -"$WORKER_PID" >/dev/null 2>&1 || true
        { wait "$WORKER_PID"; } 2>/dev/null
        set -e
      fi
      WORKER_PID=''
      finalize_worker
      exit "$WORKER_EXIT"
    }
    trap 'on_signal 130' INT
    trap 'on_signal 143' TERM
    trap 'on_signal 129' HUP
    if [ "$KIND" = code ]; then
      set -m
      (cd "$WORKTREE" && pnpm install --frozen-lockfile --offline) < /dev/null >> "$LOG" 2>&1 &
      WORKER_PID=$!
      set +m
      set +e
      { wait "$WORKER_PID"; } 2>/dev/null
      WORKER_EXIT=$?
      set -e
      COMPLETED_WORKER_PID="$WORKER_PID"
      kill -TERM -- -"$COMPLETED_WORKER_PID" >/dev/null 2>&1 || true
      WORKER_PID=''
    fi
    if [ "$WORKER_EXIT" -eq 0 ]; then
      set -m
      (cd "$WORKTREE" && "$@") < /dev/null >> "$LOG" 2>&1 &
      WORKER_PID=$!
      set +m
      set +e
      { wait "$WORKER_PID"; } 2>/dev/null
      WORKER_EXIT=$?
      set -e
      COMPLETED_WORKER_PID="$WORKER_PID"
      kill -TERM -- -"$COMPLETED_WORKER_PID" >/dev/null 2>&1 || true
      WORKER_PID=''
    fi
    trap '' INT TERM HUP
    finalize_worker
    exit "$WORKER_EXIT"
    ;;

  close)
    [ "$#" -le 4 ] || { usage >&2; exit 1; }
    BASE='main'
    if [ "$#" -gt 2 ]; then [ "$3" = --base ] && [ "$#" -eq 4 ] || { usage >&2; exit 1; }; BASE="$4"; fi
    [ -f "$RUN_DIR/round.json" ] || die 'round was never opened'
    ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees'
    if command -v lsof >/dev/null 2>&1 && LSOF_OUTPUT="$(lsof -d cwd -Fn 2>/dev/null)"; then LSOF_OK=1; else LSOF_OK=0; LSOF_OUTPUT=''; fi
    while IFS=$'\t' read -r BRANCH WORKTREE; do
      [ -n "$WORKTREE" ] || continue
      [ -d "$WORKTREE" ] || continue
      NAME="${BRANCH#refs/heads/$ROUND/}"
      valid_name "$NAME" || continue
      EXPECTED_WORKTREE="$WT_DIR/$ROUND-$NAME"
      if [ "$WORKTREE" != "$EXPECTED_WORKTREE" ]; then
        printf 'kept %s/apps/web/.next: unexpected path\n' "$WORKTREE"
        continue
      fi
      IN_USE=0
      if [ "$LSOF_OK" -eq 0 ]; then IN_USE=1; else
        while IFS= read -r CWD_PATH; do
          CWD_PATH="${CWD_PATH#n}"
          case "$CWD_PATH" in /*) ;; *) CWD_PATH="/$CWD_PATH" ;; esac
          case "$CWD_PATH" in "$WORKTREE"|"$WORKTREE"/*) IN_USE=1; break ;; esac
        done <<EOF
$(printf '%s\n' "$LSOF_OUTPUT" | sed -n 's/^n//p')
EOF
      fi
      if [ "$IN_USE" -eq 0 ]; then
        cleanup_next_if_safe "$WORKTREE" "$NAME"
      fi
    done <<EOF
$ROUND_WORKTREE_LIST
EOF
    TMP_PRUNE="$(mktemp "${TMPDIR:-/tmp}/ayc-round-prune.XXXXXX")" || die 'could not create prune report file'
    TMP_GUARD="$(mktemp "${TMPDIR:-/tmp}/ayc-round-guard.XXXXXX")" || die 'could not create guard report file'
    trap 'rm -f "$TMP_PRUNE" "$TMP_GUARD"' EXIT
    bash "$SCRIPT_DIR/wt-prune.sh" --base "$BASE" > "$TMP_PRUNE"
    cat "$TMP_PRUNE"
    ROUND_WORKTREE_LIST="$(round_worktrees)" || die 'could not list round worktrees after prune'
    set +e
    bash "$SCRIPT_DIR/footprint-guard.sh" --report-only --json > "$TMP_GUARD"
    GUARD_STATUS=$?
    set -e
    cat "$TMP_GUARD"
    KEPT_PATHS=()
    KEPT_REASONS=()
    while IFS=$'\t' read -r BRANCH WORKTREE; do
      [ -n "$WORKTREE" ] || continue
      REASON='reason unavailable'
      while IFS= read -r PRUNE_LINE; do
        case "$PRUNE_LINE" in "keep $WORKTREE: "*) REASON="${PRUNE_LINE#keep $WORKTREE: }" ;; esac
      done < "$TMP_PRUNE"
      KEPT_PATHS[${#KEPT_PATHS[@]}]="$WORKTREE"
      KEPT_REASONS[${#KEPT_REASONS[@]}]="$REASON"
      printf 'kept %s: %s\n' "$WORKTREE" "$REASON"
    done <<EOF
$ROUND_WORKTREE_LIST
EOF
    NOW="$(timestamp)"
    KEPT_COUNT="${#KEPT_PATHS[@]}"
    CLOSE_ARGS=("$KEPT_COUNT")
    if [ "$KEPT_COUNT" -gt 0 ]; then
      for ((INDEX = 0; INDEX < KEPT_COUNT; INDEX++)); do CLOSE_ARGS+=("${KEPT_PATHS[$INDEX]}"); done
    fi
    CLOSE_ARGS+=(--)
    if [ "$KEPT_COUNT" -gt 0 ]; then
      for ((INDEX = 0; INDEX < KEPT_COUNT; INDEX++)); do CLOSE_ARGS+=("${KEPT_REASONS[$INDEX]}"); done
    fi
    /usr/bin/python3 - "$TMP_GUARD" "$RUN_DIR/close.json" "$NOW" "${CLOSE_ARGS[@]}" <<'PY'
import json, sys
report_path, output_path, timestamp, count = sys.argv[1:5]
count = int(count)
paths = sys.argv[5:5 + count]
separator = 5 + count
if sys.argv[separator] != "--": raise SystemExit("invalid kept-worktree arguments")
reasons = sys.argv[separator + 1:]
with open(report_path, encoding="utf-8") as source: report = json.load(source)
after = report["after"]
kept = [{"path": path, "reason": reason} for path, reason in zip(paths, reasons)]
with open(output_path, "w", encoding="utf-8") as target:
    json.dump({"time": timestamp, "kept_worktrees": kept,
               "measurement": {"real_bytes": after["total_real_bytes"],
                               "shown_bytes": after["total_shown_bytes"],
                               "free_bytes": after["disk"]["free_bytes"]}}, target, indent=2)
    target.write("\n")
PY
    printf 'round %s closed, kept %s\n' "$ROUND" "$KEPT_COUNT"
    if [ "$KEPT_COUNT" -gt 0 ]; then exit 4; fi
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
    ;;
esac
