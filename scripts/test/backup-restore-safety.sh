#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TEST_ROOT="$(mktemp -d)"
SERVER_PID=''
cleanup() {
  if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; wait "$SERVER_PID" 2>/dev/null || true; fi
  rm -rf "$TEST_ROOT"
}
trap cleanup EXIT
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }
start_server() {
  local status="$1"
  PORT_FILE="$TEST_ROOT/port"
  REQUEST_LOG="$TEST_ROOT/requests"
  rm -f "$PORT_FILE" "$REQUEST_LOG"
  node "$ROOT/scripts/test/fake-http-server.mjs" "$status" "$PORT_FILE" "$REQUEST_LOG" >"$TEST_ROOT/server.err" 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 30); do
    [ -s "$PORT_FILE" ] && return 0
    kill -0 "$SERVER_PID" 2>/dev/null || return 1
    sleep 0.1
  done
  return 1
}
stop_server() {
  if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; wait "$SERVER_PID" 2>/dev/null || true; SERVER_PID=''; fi
}

mkdir -p "$TEST_ROOT/home" "$TEST_ROOT/bin" "$TEST_ROOT/backups"
cat > "$TEST_ROOT/bin/ayc-fallback" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "$AYC_FALLBACK_LOG"
STUB
chmod +x "$TEST_ROOT/bin/ayc-fallback"

if ! start_server 201; then
  printf 'SKIP backup.sh identity/403/fallback cases and restore liveness: sandbox could not bind the loopback fake server\n'
  exit 0
fi
COMMON_ENV=(HOME="$TEST_ROOT/home" AYC_ENV_FILE="$TEST_ROOT/missing-env" AYC_BACKUP_DIR="$TEST_ROOT/backups" AYC_BIN="$TEST_ROOT/bin/ayc-fallback" AYC_FALLBACK_LOG="$TEST_ROOT/fallback.log" AUTH_MODE=tailscale AYC_OWNER_EMAIL=owner@example.test PORT="$(cat "$PORT_FILE")")
if env "${COMMON_ENV[@]}" bash "$ROOT/scripts/backup.sh" >"$TEST_ROOT/backup-ok.out" 2>&1; then :; else cat "$TEST_ROOT/backup-ok.out" >&2; fail 'backup.sh succeeds through app'; fi
grep -Fq "POST /api/backup owner@example.test application/json" "$REQUEST_LOG" || fail 'backup.sh sends identity and JSON content-type headers'
[ ! -e "$TEST_ROOT/fallback.log" ] || fail 'successful app backup unexpectedly ran CLI fallback'
pass 'backup.sh sends the Tailscale identity and JSON content-type headers'

stop_server
if ! start_server 429; then printf 'SKIP backup HTTP 429 case: fake server stopped unexpectedly\n'; exit 0; fi
COMMON_ENV[${#COMMON_ENV[@]}-1]="PORT=$(cat "$PORT_FILE")"
if env "${COMMON_ENV[@]}" bash "$ROOT/scripts/backup.sh" >"$TEST_ROOT/backup-429.out" 2>&1; then :; else cat "$TEST_ROOT/backup-429.out" >&2; fail 'backup.sh did not accept HTTP 429 as an already-recent backup'; fi
grep -Fq 'recent backup already exists' "$TEST_ROOT/backup-429.out" || fail 'HTTP 429 was not logged as a recent backup'
pass 'backup.sh treats HTTP 429 as successful skip'

stop_server
if ! start_server 409; then printf 'SKIP backup HTTP 409 case: fake server stopped unexpectedly\n'; exit 0; fi
COMMON_ENV[${#COMMON_ENV[@]}-1]="PORT=$(cat "$PORT_FILE")"
if env "${COMMON_ENV[@]}" bash "$ROOT/scripts/backup.sh" >"$TEST_ROOT/backup-409.out" 2>&1; then fail 'backup.sh accepted HTTP 409'; fi
[ ! -e "$TEST_ROOT/fallback.log" ] || fail 'HTTP 409 unexpectedly ran CLI fallback'
grep -Fq 'HTTP 409' "$TEST_ROOT/backup-409.out" || fail 'HTTP 409 was not logged'
pass 'backup.sh rejects HTTP 409 without opening the database'

stop_server
if ! start_server 403; then printf 'SKIP backup HTTP error case: fake server stopped unexpectedly\n'; exit 0; fi
COMMON_ENV[${#COMMON_ENV[@]}-1]="PORT=$(cat "$PORT_FILE")"
if env "${COMMON_ENV[@]}" bash "$ROOT/scripts/backup.sh" >"$TEST_ROOT/backup-403.out" 2>&1; then fail 'backup.sh accepted HTTP 403'; fi
grep -Fq 'HTTP 403' "$TEST_ROOT/backup-403.out" || fail 'HTTP 403 was not logged'
pass 'backup.sh rejects HTTP 403 without opening the database'

stop_server
if ! start_server 201; then printf 'SKIP backup unreachable case: fake server stopped unexpectedly\n'; exit 0; fi
UNREACHABLE_PORT="$(cat "$PORT_FILE")"
stop_server
COMMON_ENV[${#COMMON_ENV[@]}-1]="PORT=$UNREACHABLE_PORT"
if env "${COMMON_ENV[@]}" bash "$ROOT/scripts/backup.sh" >"$TEST_ROOT/backup-offline.out" 2>&1; then :; else cat "$TEST_ROOT/backup-offline.out" >&2; fail 'backup.sh failed unavailable-app fallback'; fi
grep -Fq 'backup --dir' "$TEST_ROOT/fallback.log" || fail 'unreachable app did not run CLI fallback'
pass 'backup.sh uses CLI fallback only when the app cannot connect'

# The health fixture returns HTTP 403 to represent a protected Tailscale endpoint;
# any HTTP response still proves that the app is alive.
if ! start_server 201; then printf 'SKIP restore liveness case: fake server stopped unexpectedly\n'; exit 0; fi
RESTORE_HOME="$TEST_ROOT/restore-home"
RESTORE_DATA="$TEST_ROOT/restore-data"
RESTORE_INTO="$TEST_ROOT/restore-into"
ARCHIVE="$TEST_ROOT/ayc-2026-10-05T00-00-00.000Z.tar.gz"
mkdir -p "$RESTORE_HOME" "$RESTORE_INTO/pg"
printf 'fixture archive' > "$ARCHIVE"
printf 'keep me' > "$RESTORE_INTO/pg/sentinel"
if HOME="$RESTORE_HOME" AYC_DATA_DIR="$RESTORE_DATA" PORT="$(cat "$PORT_FILE")" node "$ROOT/bin/ayc.mjs" restore --file "$ARCHIVE" --into "$RESTORE_INTO" --force >"$TEST_ROOT/restore.out" 2>&1; then fail 'restore proceeded while health endpoint answered'; fi
grep -Fq 'stop ai.ayc.web' "$TEST_ROOT/restore.out" || fail 'restore liveness refusal did not explain how to stop the app'
[ "$(cat "$RESTORE_INTO/pg/sentinel")" = 'keep me' ] || fail 'restore changed live target data'
pass 'ayc restore --force refuses when the health endpoint answers'
