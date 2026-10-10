#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." >/dev/null 2>&1 && pwd -P)"
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

if [ "$(uname -s)" != Darwin ]; then
  printf 'SKIP footprint: needs macOS APFS\n'
  exit 0
fi

T="$(mktemp -d "${TMPDIR:-/tmp}/ayc-footprint.XXXXXX")" || fail 'could not create temporary directory'
cleanup() { rm -rf "$T"; }
trap cleanup EXIT
mkdir -p "$T/outside" "$T/tree/sub"
dd if=/dev/urandom of="$T/outside/source" bs=1048576 count=4 >/dev/null 2>&1
if ! cp -c "$T/outside/source" "$T/tree/clone" 2>/dev/null; then
  printf 'SKIP footprint: needs macOS APFS\n'
  exit 0
fi
dd if=/dev/urandom of="$T/tree/unique" bs=1048576 count=2 >/dev/null 2>&1
dd if=/dev/urandom of="$T/tree/sub/link-a" bs=1048576 count=1 >/dev/null 2>&1
ln "$T/tree/sub/link-a" "$T/tree/sub/link-b"
ln -s "$T/outside/source" "$T/tree/sym"

inventory() { find "$T/outside" "$T/tree" -print | sort; }
BEFORE="$(inventory)"
JSON_OUT="$T/json.out"
TEXT_OUT="$T/text.out"
if ! bash "$ROOT/scripts/footprint.sh" --json --target "$T/tree" --target "$T/absent" > "$JSON_OUT"; then
  fail 'JSON measurement failed'
fi
AFTER_JSON="$(inventory)"
[ "$BEFORE" = "$AFTER_JSON" ] || fail 'JSON measurement changed fixture file list'
pass 'JSON measurement leaves fixture file list unchanged'

if ! /usr/bin/python3 - "$JSON_OUT" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as stream:
    data = json.load(stream)
assert len(data["targets"]) == 2
tree, absent = data["targets"]
assert tree["exists"] is True
assert absent["exists"] is False and absent["shown_bytes"] == 0 and absent["real_bytes"] == 0
assert abs(tree["shown_bytes"] - 7 * 1024 * 1024) <= 0.05 * 7 * 1024 * 1024
assert abs(tree["real_bytes"] - 3 * 1024 * 1024) <= 0.05 * 3 * 1024 * 1024
assert tree["files"] >= 4
PY
then
  fail 'JSON target and APFS size assertions failed'
fi
pass 'JSON reports existing tree, absent target, clone sharing, unique data, hardlink and symlink'

DU_BYTES="$(du -sk "$T/tree" | awk '{print $1 * 1024}')"
SHOWN_BYTES="$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["targets"][0]["shown_bytes"])' "$JSON_OUT")"
if ! /usr/bin/python3 - "$SHOWN_BYTES" "$DU_BYTES" <<'PY'
import sys
shown, du = map(int, sys.argv[1:])
assert abs(shown - du) <= 0.05 * du
PY
then
  fail 'shown bytes disagree with du by more than 5 percent'
fi
pass 'shown bytes agree with du within 5 percent'

if ! bash "$ROOT/scripts/footprint.sh" --target "$T/tree" --target "$T/absent" > "$TEXT_OUT"; then
  fail 'text measurement failed'
fi
grep -Fq "$T/absent" "$TEXT_OUT" || fail 'text output omitted absent path'
grep -Fq 'missing' "$TEXT_OUT" || fail 'text output did not mark absent target missing'
grep -Fq 'Disk:' "$TEXT_OUT" || fail 'text output omitted free-space line'
pass 'text output marks absent target and reports free space'
AFTER_TEXT="$(inventory)"
[ "$BEFORE" = "$AFTER_TEXT" ] || fail 'text measurement changed fixture file list'
pass 'text measurement leaves fixture file list unchanged'
