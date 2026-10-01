#!/bin/bash
set -u
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
if [ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ]; then
  printf 'Usage: scripts/smoke.sh [url]\n'
  exit 0
fi
load_env
BASE_URL="${1:-${AYC_PUBLIC_URL:-}}"
if [ -z "$BASE_URL" ] || [ "$BASE_URL" = 'https://<magicdns>:8443' ]; then
  printf 'FAIL public URL configured\n'; exit 1
fi
BASE_URL="${BASE_URL%/}"
OWNER_HEADER=()
case "$BASE_URL" in
  http://127.0.0.1:*|https://127.0.0.1:*|http://127.0.0.1|https://127.0.0.1)
    [ -n "${AYC_OWNER_EMAIL:-}" ] && OWNER_HEADER=(-H "Tailscale-User-Login: $AYC_OWNER_EMAIL") ;;
esac
FAILURES=0
TMP_FILE="$(mktemp)"
trap 'rm -f "$TMP_FILE"' EXIT
check_http() {
  local label
  local path
  local expected_status
  local expected_text
  local status
  label="$1"
  path="$2"
  expected_status="$3"
  expected_text="${4:-}"
  status="$(curl -sS -o "$TMP_FILE" -w '%{http_code}' ${OWNER_HEADER[@]+"${OWNER_HEADER[@]}"} "$BASE_URL$path" 2>/dev/null || true)"
  if [ "$status" = "$expected_status" ] && { [ -z "$expected_text" ] || grep -Fq "$expected_text" "$TMP_FILE"; }; then
    printf 'PASS %s\n' "$label"
  else
    printf 'FAIL %s (HTTP %s)\n' "$label" "${status:-request error}"
    FAILURES=$((FAILURES + 1))
  fi
}
health_status="$(curl -sS -o "$TMP_FILE" -w '%{http_code}' "$BASE_URL/api/health" 2>/dev/null || true)"
if [ "$health_status" = 200 ] && node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const x=JSON.parse(s);process.exit(x.ok===true&&x.db==="ok"?0:1)}catch{process.exit(1)}})' < "$TMP_FILE"; then
  printf 'PASS /api/health (ok:true, db:ok)\n'
else
  printf 'FAIL /api/health (HTTP %s; expected ok:true and db:ok)\n' "${health_status:-request error}"
  FAILURES=$((FAILURES + 1))
fi
check_http 'home page' '/' 200 'Ace Your Classes'
check_http 'physics course page' '/c/physics-1' 200
if TS="$(find_tailscale 2>/dev/null)" && "$TS" serve status 2>/dev/null | grep -Fq ':8443'; then
  printf 'PASS Tailscale serve :8443\n'
else
  printf 'FAIL Tailscale serve :8443\n'
  FAILURES=$((FAILURES + 1))
fi
[ "$FAILURES" -eq 0 ]
