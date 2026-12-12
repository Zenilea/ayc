#!/bin/bash
# ayc doctor reports whether ANTHROPIC_API_KEY is set when Claude is the effective
# tutor or grader provider, and never prints the key.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }
ROW='ANTHROPIC_API_KEY for Claude Haiku 5.5'
SECRET='sk-ant-test-do-not-leak-1234567890'

mkdir -p "$TMP/home/.config/ayc"
doctor() {
  # A fixture HOME keeps the real environment file out; launchctl and friends may fail,
  # which only affects unrelated rows. The data and backup dirs are throwaway.
  env -i HOME="$TMP/home" PATH="$PATH" AYC_DATA_DIR="$TMP/data" AYC_BACKUP_DIR="$TMP/backups" "$@" \
    node "$ROOT/bin/ayc.mjs" doctor 2>&1 || true
}

OUT="$(doctor)"
printf '%s\n' "$OUT" | grep -F "$ROW" | grep -q 'FAIL.*missing' || fail 'default provider with no key must report missing'

OUT="$(doctor ANTHROPIC_API_KEY="$SECRET")"
printf '%s\n' "$OUT" | grep -F "$ROW" | grep -q 'PASS.*set' || fail 'a configured key must report set'
printf '%s\n' "$OUT" | grep -Fq "$SECRET" && fail 'doctor printed the API key'

OUT="$(doctor AYC_TUTOR_PROVIDER=gemini AYC_GRADER_PROVIDER=anthropic)"
printf '%s\n' "$OUT" | grep -Fq "$ROW" || fail 'an anthropic grader alone must be checked'

OUT="$(doctor AYC_TUTOR_PROVIDER=gemini AYC_GRADER_PROVIDER=gemini)"
printf '%s\n' "$OUT" | grep -Fq "$ROW" && fail 'archived Gemini setup must not require the Claude key'
printf '%s\n' "$OUT" | grep -F 'Archived Vertex provider' | grep -q 'WARN.*AYC_TUTOR_PROVIDER and AYC_GRADER_PROVIDER=gemini' || fail 'an env file pinning Gemini must warn'

OUT="$(doctor AYC_TUTOR_PROVIDER=gemini AYC_GRADER_PROVIDER=anthropic ANTHROPIC_API_KEY="$SECRET")"
printf '%s\n' "$OUT" | grep -F 'Archived Vertex provider' | grep -q 'WARN.*AYC_TUTOR_PROVIDER=gemini' || fail 'a tutor left on Gemini must warn'

OUT="$(doctor ANTHROPIC_API_KEY="$SECRET")"
printf '%s\n' "$OUT" | grep -Fq 'Archived Vertex provider' && fail 'the Claude default must not warn about Vertex'

printf 'ANTHROPIC_API_KEY=%s\n' "$SECRET" > "$TMP/home/.config/ayc/ayc.env"
OUT="$(doctor)"
printf '%s\n' "$OUT" | grep -F "$ROW" | grep -q 'PASS.*set' || fail 'a key in the environment file must report set'
printf '%s\n' "$OUT" | grep -Fq "$SECRET" && fail 'doctor printed the API key from the environment file'
pass 'doctor checks ANTHROPIC_API_KEY for Claude providers without printing it, and warns about an archived Vertex provider'
