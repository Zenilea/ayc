#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TEST_ROOT="$(mktemp -d)"
trap 'rm -rf "$TEST_ROOT"' EXIT
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }
HOME_FIXTURE="$TEST_ROOT/home"
SHIM_DIR="$TEST_ROOT/bin"
mkdir -p "$HOME_FIXTURE" "$SHIM_DIR"
cat > "$SHIM_DIR/launchctl" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "$LAUNCHCTL_LOG"
exit 1
STUB
chmod +x "$SHIM_DIR/launchctl"
if OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run 2>&1)"; then :; else printf '%s\n' "$OUTPUT" >&2; fail 'install.sh --dry-run returned failure'; fi
[ ! -e "$TEST_ROOT/launchctl.log" ] || fail 'dry-run called launchctl'
[ -z "$(find "$HOME_FIXTURE" -mindepth 1 -print -quit)" ] || fail 'dry-run wrote files under HOME'
printf '%s\n' "$OUTPUT" | grep -Fq "write $HOME_FIXTURE/.config/ayc/ayc.env" || fail 'dry-run did not report env file write'
printf '%s\n' "$OUTPUT" | grep -Fq 'kickstart -k gui/' || fail 'dry-run did not report web/tutor kickstarts'
if printf '%s\n' "$OUTPUT" | grep -Fq "kickstart -k gui/$(id -u)/ai.ayc.backup"; then fail 'dry-run reports a backup kickstart'; fi
pass 'install.sh --dry-run reports actions without calling launchctl or writing under HOME'
