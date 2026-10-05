#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SCRIPT_DIR/lib.sh"
usage() { cat <<'USAGE'
Usage: scripts/setup.sh [--no-pull] [--https]
Deploy the current checkout, restart the web LaunchAgent, and run smoke checks.
USAGE
}
no_pull=0
publish_https=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --no-pull) no_pull=1 ;;
    --https) publish_https=1 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done
ROOT="$(repo_root)"
UID_NUM="$(id -u)"
WEB_SERVICE="gui/$UID_NUM/ai.ayc.web"
if ! launchctl print "$WEB_SERVICE" >/dev/null 2>&1; then
  die "LaunchAgent ai.ayc.web is not loaded; run scripts/install.sh first"
fi
if [ "$no_pull" -eq 0 ]; then
  git -C "$ROOT" pull --ff-only
fi
cd "$ROOT"
pnpm install --frozen-lockfile
pnpm build
STANDALONE="$ROOT/apps/web/.next/standalone/apps/web"
mkdir -p "$STANDALONE/.next"
if [ -d "$ROOT/apps/web/.next/static" ]; then
  rm -rf "$STANDALONE/.next/static"
  cp -R "$ROOT/apps/web/.next/static" "$STANDALONE/.next/static"
fi
if [ -d "$ROOT/apps/web/public" ]; then
  rm -rf "$STANDALONE/public"
  cp -R "$ROOT/apps/web/public" "$STANDALONE/public"
fi
SHORT_SHA="$(git -C "$ROOT" rev-parse --short HEAD)"
CONFIG_DIR="$HOME/.config/ayc"
mkdir -p "$CONFIG_DIR"
printf '%s\n' "$SHORT_SHA" > "$CONFIG_DIR/commit"
chmod 600 "$CONFIG_DIR/commit"
launchctl kickstart -k "$WEB_SERVICE"
TUTOR_SERVICE="gui/$UID_NUM/ai.ayc.tutor"
if launchctl print "$TUTOR_SERVICE" >/dev/null 2>&1; then
  launchctl kickstart -k "$TUTOR_SERVICE"
fi
log "Waiting for health endpoint"
ready=0
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8790/api/health >/dev/null; then ready=1; break; fi
  sleep 1
done
[ "$ready" -eq 1 ] || die "health endpoint did not become ready within 60 seconds"
if [ "$publish_https" -eq 1 ]; then
  load_env
  TS="$(find_tailscale)" || die "Tailscale CLI was not found"
  "$TS" serve --bg --https=8443 http://127.0.0.1:8790
fi
"$SCRIPT_DIR/smoke.sh"
HEALTH_JSON="$(curl -fsS http://127.0.0.1:8790/api/health)" || die "could not read deployed health commit"
HEALTH_COMMIT="$(printf '%s' "$HEALTH_JSON" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).commit ?? ""))}catch{process.exit(1)}})')" || die "health endpoint returned invalid JSON"
log "Deployed short SHA: $SHORT_SHA"
log "Health JSON commit: $HEALTH_COMMIT"
if [ "$SHORT_SHA" = "$HEALTH_COMMIT" ]; then
  log "Commit status: MATCH"
else
  log "WARNING: deployed short SHA and health commit do not match"
fi
