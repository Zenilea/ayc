#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TEST_ROOT="$(mktemp -d)"
cleanup() { rm -rf "$TEST_ROOT"; }
trap cleanup EXIT

fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

TSX="${AYC_TSX:-$ROOT/packages/content/node_modules/.bin/tsx}"
if [ ! -x "$TSX" ]; then
  printf 'NOTE content-check root test skipped: tsx is not installed\n'
  exit 0
fi

FIXTURE="$TEST_ROOT/content"
mkdir -p "$FIXTURE/courses/physics-1/units/1/topics" "$FIXTURE/questions"
cp "$ROOT/packages/content/courses/physics-1/course.yaml" \
  "$FIXTURE/courses/physics-1/course.yaml"
printf 'id: "1.1"\n' > \
  "$FIXTURE/courses/physics-1/units/1/topics/1.1.yaml"

if (cd "$TEST_ROOT" && "$TSX" "$ROOT/packages/content/bin/content-check.ts" \
  --root "$FIXTURE") > "$TEST_ROOT/check.out" 2>&1; then
  fail 'broken fixture unexpectedly passed content-check'
fi
grep -Fq 'physics-1' "$TEST_ROOT/check.out" || {
  cat "$TEST_ROOT/check.out" >&2
  fail 'fixture failure did not mention physics-1'
}
if ! grep -Fq 'courses/physics-1' "$TEST_ROOT/check.out"; then
  cat "$TEST_ROOT/check.out" >&2
  fail 'fixture failure did not identify the fixture path or topic file'
fi
if grep -Fq "$ROOT/packages/content/courses" "$TEST_ROOT/check.out"; then
  cat "$TEST_ROOT/check.out" >&2
  fail 'fixture check mentioned the repository content path'
fi
pass 'content-check --root reports a defect in the selected fixture'

if (cd "$TEST_ROOT" && "$TSX" "$ROOT/packages/content/bin/content-check.ts" \
  --root "$FIXTURE/absent") > "$TEST_ROOT/absent.out" 2>&1; then
  fail '--root without a courses directory unexpectedly passed'
else
  STATUS=$?
fi
[ "$STATUS" -eq 2 ] || fail "missing courses directory exited $STATUS instead of 2"
grep -Fq "content-check: --root $FIXTURE/absent has no courses directory" \
  "$TEST_ROOT/absent.out" || {
  cat "$TEST_ROOT/absent.out" >&2
  fail 'missing courses directory message was incorrect'
}
pass 'content-check --root rejects a directory without courses'

"$TSX" "$ROOT/packages/content/bin/content-check.ts" --help \
  > "$TEST_ROOT/help.out" 2>&1 || fail '--help did not exit 0'
grep -Fq 'Usage: content-check' "$TEST_ROOT/help.out" || fail '--help omitted usage'
pass 'content-check --help prints usage'
