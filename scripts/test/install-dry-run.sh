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
printf '%s\n' "$OUTPUT" | grep -Fq 'generate a 64-character AYC_TUTOR_SECRET' || fail 'dry-run did not report secret generation'
printf '%s\n' "$OUTPUT" | grep -Fq 'remove group and other permissions recursively' || fail 'dry-run did not report data permission tightening'
printf '%s\n' "$OUTPUT" | grep -Fq 'kickstart -k gui/' || fail 'dry-run did not report web/tutor kickstarts'
if printf '%s\n' "$OUTPUT" | grep -Fq "kickstart -k gui/$(id -u)/ai.ayc.backup"; then fail 'dry-run reports a backup kickstart'; fi
printf '%s\n' "$OUTPUT" | grep -Fq 'ai.ayc.footprint.plist' || fail 'dry-run omitted footprint plist'
if printf '%s\n' "$OUTPUT" | grep -Fq "kickstart -k gui/$(id -u)/ai.ayc.footprint"; then fail 'dry-run reports a footprint kickstart'; fi
pass 'install.sh --dry-run reports actions without calling launchctl or writing under HOME'
OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run --footprint-only 2>&1)" || fail 'footprint-only dry-run failed'
printf '%s\n' "$OUTPUT" | grep -Fq 'ai.ayc.footprint.plist' || fail 'footprint-only dry-run omitted its plist'
if printf '%s\n' "$OUTPUT" | grep -Fq "kickstart -k gui/$(id -u)/ai.ayc.footprint"; then fail 'footprint-only dry-run reports a kickstart'; fi
pass 'install.sh --footprint-only dry-run reports plist without kickstart'

# Existing agents rooted in another checkout must block even a dry run unless the
# operator explicitly chooses relocation.
mkdir -p "$HOME_FIXTURE/Library/LaunchAgents"
cat > "$HOME_FIXTURE/Library/LaunchAgents/ai.ayc.web.plist" <<'PLIST'
<dict><key>ProgramArguments</key><array><string>/bin/bash</string><string>/old/production/checkout/scripts/run-web.sh</string></array><key>WorkingDirectory</key><string>/old/production/checkout</string></dict>
PLIST
if OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run --tutor-only 2>&1)"; then fail 'relocation guard allowed dry-run against another checkout'; fi
printf '%s\n' "$OUTPUT" | grep -Fq '/old/production/checkout' || fail 'relocation refusal omitted installed checkout root'
printf '%s\n' "$OUTPUT" | grep -Fq "$ROOT" || fail 'relocation refusal omitted current checkout root'
grep -Fq '/old/production/checkout' "$HOME_FIXTURE/Library/LaunchAgents/ai.ayc.web.plist" || fail 'relocation guard changed installed plist'
OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run --relocate --tutor-only 2>&1)" || fail 'explicit --relocate dry-run was refused'
printf '%s\n' "$OUTPUT" | grep -Fq 'DRY RUN: write' || fail '--relocate did not continue with planned install'
pass 'install.sh requires --relocate when installed agents point at another checkout'

# WorkingDirectory must guard every agent type, including agents without a
# scripts/run-* ProgramArgument such as doc-sync.
HOME_DOCSYNC="$TEST_ROOT/docsync-home"
DOCSYNC_AGENTS="$HOME_DOCSYNC/Library/LaunchAgents"
mkdir -p "$DOCSYNC_AGENTS"
cat > "$DOCSYNC_AGENTS/ai.ayc.docsync.plist" <<'PLIST'
<dict><key>Label</key><string>ai.ayc.docsync</string><key>WorkingDirectory</key><string>/old/docsync/checkout</string></dict>
PLIST
if OUTPUT="$(HOME="$HOME_DOCSYNC" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --docsync-only 2>&1)"; then fail 'normal install ignored a foreign docsync WorkingDirectory'; fi
printf '%s\n' "$OUTPUT" | grep -Fq '/old/docsync/checkout' || fail 'docsync install refusal omitted installed root'
printf '%s\n' "$OUTPUT" | grep -Fq "$ROOT" || fail 'docsync install refusal omitted current root'
[ ! -e "$HOME_DOCSYNC/.config" ] || fail 'refused docsync install wrote config files'
if OUTPUT="$(HOME="$HOME_DOCSYNC" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run --docsync-only 2>&1)"; then fail 'dry-run ignored a foreign docsync WorkingDirectory'; fi
printf '%s\n' "$OUTPUT" | grep -Fq '/old/docsync/checkout' || fail 'docsync dry-run refusal omitted installed root'
OUTPUT="$(HOME="$HOME_DOCSYNC" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --dry-run --relocate --docsync-only 2>&1)" || fail 'doc-sync --relocate dry-run was refused'
printf '%s\n' "$OUTPUT" | grep -Fq 'DRY RUN: write' || fail 'doc-sync --relocate dry-run did not proceed'
cat > "$SHIM_DIR/launchctl" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "$LAUNCHCTL_LOG"
[ "${1:-}" = print ] && exit 1
exit 0
STUB
chmod +x "$SHIM_DIR/launchctl"
if OUTPUT="$(HOME="$HOME_DOCSYNC" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --relocate --docsync-only 2>&1)"; then :; else printf '%s\n' "$OUTPUT" >&2; fail 'doc-sync --relocate install did not proceed'; fi
grep -Fq "<key>WorkingDirectory</key><string>$ROOT</string>" "$DOCSYNC_AGENTS/ai.ayc.docsync.plist" || fail 'relocated docsync plist does not point at this checkout'
pass 'install.sh guards docsync WorkingDirectory for installs and dry-runs'

# Real install mutations stay in this fake HOME. Verify generated secret and mode
# tightening without exposing the secret in installer output.
rm -rf "$HOME_FIXTURE/Library/LaunchAgents"
mkdir -p "$HOME_FIXTURE/.config/ayc" "$HOME_FIXTURE/.local/share/ayc/logs" "$HOME_FIXTURE/.local/share/ayc/subdir"
printf 'KEEP_ME=1\nAYC_TUTOR_SECRET=short\n' > "$HOME_FIXTURE/.config/ayc/ayc.env"
chmod 666 "$HOME_FIXTURE/.config/ayc/ayc.env"
chmod 777 "$HOME_FIXTURE/.local/share/ayc" "$HOME_FIXTURE/.local/share/ayc/logs" "$HOME_FIXTURE/.local/share/ayc/subdir"
touch "$HOME_FIXTURE/.local/share/ayc/subdir/data"
chmod 666 "$HOME_FIXTURE/.local/share/ayc/subdir/data"
cat > "$SHIM_DIR/launchctl" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "$LAUNCHCTL_LOG"
if [ "${1:-}" = print ]; then
  [ "${AYC_LAUNCHCTL_WEB_LOADED:-0}" = 1 ] && exit 0
  exit 1
fi
exit 0
STUB
chmod +x "$SHIM_DIR/launchctl"
if OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" bash "$ROOT/scripts/install.sh" --tutor-only 2>&1)"; then :; else printf '%s\n' "$OUTPUT" >&2; fail 'isolated install failed'; fi
mode_of() { stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1"; }
[ "$(mode_of "$HOME_FIXTURE/.config/ayc/ayc.env")" = 600 ] || fail 'env file mode is not 0600'
[ "$(mode_of "$HOME_FIXTURE/.local/share/ayc")" = 700 ] || fail 'data dir mode is not 0700'
[ "$(mode_of "$HOME_FIXTURE/.local/share/ayc/logs")" = 700 ] || fail 'logs dir mode is not 0700'
[ "$(mode_of "$HOME_FIXTURE/.local/share/ayc/subdir/data")" = 600 ] || fail 'nested data file retained group/other permissions'
grep -Fxq 'KEEP_ME=1' "$HOME_FIXTURE/.config/ayc/ayc.env" || fail 'secret update removed unrelated env lines'
SECRET="$(sed -n 's/^AYC_TUTOR_SECRET=//p' "$HOME_FIXTURE/.config/ayc/ayc.env")"
[ "${#SECRET}" -eq 64 ] || fail 'installer did not generate a 64-character tutor secret'
if printf '%s\n' "$OUTPUT" | grep -Fq "$SECRET"; then fail 'installer printed the generated secret'; fi
grep -Fq '/usr/bin:/bin:/usr/sbin:/sbin:' "$HOME_FIXTURE/Library/LaunchAgents/ai.ayc.tutor.plist" || fail 'plist PATH lacks fixed system prefix'
NODE_DIR="$(dirname "$(command -v node)")"
grep -Fq "$NODE_DIR" "$HOME_FIXTURE/Library/LaunchAgents/ai.ayc.tutor.plist" || fail 'plist PATH lacks the resolved node directory'
if grep -Fq "$SHIM_DIR" "$HOME_FIXTURE/Library/LaunchAgents/ai.ayc.tutor.plist"; then fail 'plist PATH captured the caller PATH'; fi
printf 'KEEP_ME=1\nAYC_TUTOR_SECRET=short\n' > "$HOME_FIXTURE/.config/ayc/ayc.env"
if OUTPUT="$(HOME="$HOME_FIXTURE" PATH="$SHIM_DIR:$PATH" LAUNCHCTL_LOG="$TEST_ROOT/launchctl.log" AYC_LAUNCHCTL_WEB_LOADED=1 bash "$ROOT/scripts/install.sh" --tutor-only 2>&1)"; then :; else printf '%s\n' "$OUTPUT" >&2; fail 'isolated loaded-web install failed'; fi
grep -Fq "kickstart -k gui/$(id -u)/ai.ayc.web" "$TEST_ROOT/launchctl.log" || fail 'secret update did not kickstart already-loaded web agent'
pass 'installer generates a private secret, tightens data permissions, and uses fixed PATH'
