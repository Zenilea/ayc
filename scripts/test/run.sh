#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TEST_ROOT="$(mktemp -d)"
cleanup() { if [ -n "${SERVER_PID:-}" ]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; wait "$SERVER_PID" 2>/dev/null || true; fi; rm -rf "$TEST_ROOT"; }
trap cleanup EXIT

fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS %s\n' "$*"; }

while IFS= read -r script; do bash -n "$script" || fail "bash -n $script"; done < <(find "$ROOT/scripts" -type f -name '*.sh' -print)
pass 'bash -n on all shell scripts'
python3 -m unittest "$ROOT/scripts/test/test_check_visual_patterns.py"
pass 'visual pattern gate unit tests'
bash "$ROOT/scripts/test/ports.sh"
bash "$ROOT/scripts/test/tutor-bridge.sh"
bash "$ROOT/scripts/test/backup-job.sh"
bash "$ROOT/scripts/test/backup-restore-safety.sh"
bash "$ROOT/scripts/test/doctor-anthropic.sh"
bash "$ROOT/scripts/test/wt-prune.sh"
bash "$ROOT/scripts/test/footprint.sh"
bash "$ROOT/scripts/test/content-check-root.sh"
bash "$ROOT/scripts/test/footprint-guard.sh"
bash "$ROOT/scripts/test/round.sh"
bash "$ROOT/scripts/test/install-dry-run.sh"
grep -Fq '"ayc": "node bin/ayc.mjs"' "$ROOT/package.json" || fail 'root package.json must define the ayc script'
if grep -Fq 'pnpm exec ayc' "$ROOT/docs/operations.md"; then fail 'docs must not use pnpm exec ayc (pnpm 12 does not link the root bin)'; fi
pass 'ayc CLI is reachable through pnpm ayc and the docs use it'
grep -Fq 'export HOSTNAME=127.0.0.1' "$ROOT/scripts/run-web.sh" || fail 'run-web.sh must export HOSTNAME=127.0.0.1'
pass 'run-web.sh always exports HOSTNAME=127.0.0.1'

# Exercise the same plist renderer used by install_agent without calling launchctl.
. "$ROOT/scripts/lib.sh"
RENDERED_PLIST="$TEST_ROOT/rendered-web.plist"
RENDER_ROOT="$TEST_ROOT/render-root"
RENDER_DATA="$TEST_ROOT/render-data"
RENDER_PATH="$TEST_ROOT/render-bin:/usr/bin"
render_plist "$ROOT/launchd/ai.ayc.web.plist.tmpl" "$RENDERED_PLIST" "$RENDER_ROOT" "$RENDER_DATA" "$RENDER_PATH"
grep -Fq "$RENDER_ROOT/scripts/run-web.sh" "$RENDERED_PLIST" || fail 'plist renderer REPO_ROOT substitution'
grep -Fq "$RENDER_PATH" "$RENDERED_PLIST" || fail 'plist renderer PATH substitution'
grep -Fq "$RENDER_DATA/logs/web.log" "$RENDERED_PLIST" || fail 'plist renderer DATA_DIR substitution'
if grep -Fq '{{' "$RENDERED_PLIST"; then fail 'plist renderer left an unsubstituted placeholder'; fi
pass 'plist renderer substitutes REPO_ROOT, PATH, and DATA_DIR without launchctl'

# The tutor LaunchAgent renders with the same substitutions as the web one.
RENDERED_TUTOR="$TEST_ROOT/rendered-tutor.plist"
render_plist "$ROOT/launchd/ai.ayc.tutor.plist.tmpl" "$RENDERED_TUTOR" "$RENDER_ROOT" "$RENDER_DATA" "$RENDER_PATH"
grep -Fq "$RENDER_ROOT/scripts/run-tutor.sh" "$RENDERED_TUTOR" || fail 'tutor plist REPO_ROOT substitution'
grep -Fq "$RENDER_DATA/logs/tutor.log" "$RENDERED_TUTOR" || fail 'tutor plist DATA_DIR substitution'
grep -Fq '<string>ai.ayc.tutor</string>' "$RENDERED_TUTOR" || fail 'tutor plist label'
if grep -Fq '{{' "$RENDERED_TUTOR"; then fail 'tutor plist left an unsubstituted placeholder'; fi
pass 'tutor plist renders with the shared substitutions'

RENDERED_FOOTPRINT="$TEST_ROOT/rendered-footprint.plist"
render_plist "$ROOT/launchd/ai.ayc.footprint.plist.tmpl" "$RENDERED_FOOTPRINT" "$RENDER_ROOT" "$RENDER_DATA" "$RENDER_PATH"
grep -Fq 'scripts/footprint-guard.sh' "$RENDERED_FOOTPRINT" || fail 'footprint plist script argument'
grep -Fq '<string>--report-only</string>' "$RENDERED_FOOTPRINT" || fail 'footprint plist report-only argument'
grep -Fq '<string>--fail-on-leftovers</string>' "$RENDERED_FOOTPRINT" || fail 'footprint plist fail-on-leftovers argument'
grep -Fq '<string>--notify</string>' "$RENDERED_FOOTPRINT" || fail 'footprint plist notify argument'
grep -Fq 'logs/footprint.log' "$RENDERED_FOOTPRINT" || fail 'footprint plist log path'
grep -Fq '<string>ai.ayc.footprint</string>' "$RENDERED_FOOTPRINT" || fail 'footprint plist label'
if grep -Fq '{{' "$RENDERED_FOOTPRINT"; then fail 'footprint plist left an unsubstituted placeholder'; fi
pass 'footprint plist renders with the shared substitutions'

# run-tutor.sh must say what to do rather than starting a service that cannot work.
if [ -f "$ROOT/apps/tutor-bridge/dist/index.js" ]; then
  pass 'tutor bridge is built'
else
  printf 'NOTE tutor bridge is not built; run pnpm --filter @ayc/tutor-bridge build\n'
fi

mkdir -p "$TEST_ROOT/setup-bin"
cat > "$TEST_ROOT/setup-bin/launchctl" <<'LAUNCHCTL'
#!/bin/sh
exit 1
LAUNCHCTL
chmod +x "$TEST_ROOT/setup-bin/launchctl"
if SETUP_OUTPUT="$(PATH="$TEST_ROOT/setup-bin:$PATH" bash "$ROOT/scripts/setup.sh" --no-pull 2>&1)"; then
  fail 'setup continued without a loaded web LaunchAgent'
fi
printf '%s\n' "$SETUP_OUTPUT" | grep -Fq 'run scripts/install.sh first' || fail 'setup missing install instruction for unloaded LaunchAgent'
pass 'setup stops clearly when ai.ayc.web is not loaded'

# Run setup against a disposable checkout with command shims to verify commit ordering.
SETUP_REPO="$TEST_ROOT/setup-repo"
SETUP_HOME="$TEST_ROOT/setup-home"
SETUP_BIN="$TEST_ROOT/setup-bin-loaded"
SETUP_ORDER="$TEST_ROOT/setup-order.log"
SETUP_SHA='abc1234'
mkdir -p "$SETUP_REPO/scripts" "$SETUP_REPO/apps/web/.next/static" "$SETUP_HOME" "$SETUP_BIN"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/setup.sh" "$ROOT/scripts/smoke.sh" "$SETUP_REPO/scripts/"
touch "$SETUP_REPO/apps/web/.next/static/fixture.js"
cat > "$SETUP_BIN/launchctl" <<'LAUNCHCTL'
#!/bin/sh
if [ "${1:-}" = print ]; then
  printf 'print\n' >> "$AYC_SETUP_ORDER"
  exit 0
fi
if [ "${1:-}" = kickstart ]; then
  commit_file="$HOME/.config/ayc/commit"
  [ -s "$commit_file" ] || exit 2
  case "${3:-}" in */ai.ayc.tutor) printf 'kickstart-tutor\n' >> "$AYC_SETUP_ORDER" ;; *) printf 'kickstart:%s\n' "$(cat "$commit_file")" >> "$AYC_SETUP_ORDER" ;; esac
  exit 0
fi
exit 1
LAUNCHCTL
cat > "$SETUP_BIN/pnpm" <<'PNPM'
#!/bin/sh
printf 'pnpm %s\n' "$*" >> "$AYC_SETUP_ORDER"
PNPM
cat > "$SETUP_BIN/git" <<'GIT'
#!/bin/sh
case "$*" in
  *'rev-parse --short HEAD'*) printf '%s\n' "$AYC_SETUP_SHA" ;;
  *) exit 1 ;;
esac
GIT
cat > "$SETUP_BIN/curl" <<'CURL'
#!/bin/sh
output_file=''
write_status=0
url=''
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) output_file="$2"; shift 2; continue ;;
    -w) write_status=1; shift 2; continue ;;
    -H) shift 2; continue ;;
    http*) url="$1" ;;
  esac
  shift
done
case "$url" in
  */api/health) body="{\"ok\":true,\"db\":\"ok\",\"commit\":\"$AYC_SETUP_SHA\"}" ;;
  */c/physics-1) body='Physics 1' ;;
  */) body='Ace Your Classes' ;;
  *) exit 22 ;;
esac
if [ -n "$output_file" ]; then printf '%s' "$body" > "$output_file"; else printf '%s' "$body"; fi
if [ "$write_status" -eq 1 ]; then printf '200'; fi
CURL
cat > "$SETUP_BIN/tailscale" <<'TAILSCALE'
#!/bin/sh
if [ "${1:-}" = serve ] && [ "${2:-}" = status ]; then printf 'https://fixture.ts.net:8443\n'; exit 0; fi
exit 1
TAILSCALE
chmod +x "$SETUP_BIN/launchctl" "$SETUP_BIN/pnpm" "$SETUP_BIN/git" "$SETUP_BIN/curl" "$SETUP_BIN/tailscale"
if SETUP_OUTPUT="$(PATH="$SETUP_BIN:$PATH" HOME="$SETUP_HOME" AYC_ENV_FILE="$TEST_ROOT/config/no-env" AYC_PUBLIC_URL='http://127.0.0.1:8790' AYC_OWNER_EMAIL='owner@example.test' AYC_SETUP_ORDER="$SETUP_ORDER" AYC_SETUP_SHA="$SETUP_SHA" bash "$SETUP_REPO/scripts/setup.sh" --no-pull 2>&1)"; then
  :
else
  printf '%s\n' "$SETUP_OUTPUT" >&2
  fail 'setup ordering fixture failed'
fi
grep -Fq "kickstart:$SETUP_SHA" "$SETUP_ORDER" || fail 'setup did not write commit before kickstart'
grep -Fq 'kickstart-tutor' "$SETUP_ORDER" || fail 'setup did not restart the loaded tutor bridge'
printf '%s\n' "$SETUP_OUTPUT" | grep -Fq "Deployed short SHA: $SETUP_SHA" || fail 'setup did not print deployed short SHA'
printf '%s\n' "$SETUP_OUTPUT" | grep -Fq "Health JSON commit: $SETUP_SHA" || fail 'setup did not print health commit'
printf '%s\n' "$SETUP_OUTPUT" | grep -Fq 'Commit status: MATCH' || fail 'setup did not report matching commits'
pass 'setup writes commit before restart, restarts loaded tutor, and reports deployed/health commits'

# Build an isolated repo with a remote main and one unpublished commit.
REMOTE="$TEST_ROOT/remote.git"
FAKE_REPO="$TEST_ROOT/repo"
git init --bare "$REMOTE" >/dev/null
git init -b main "$FAKE_REPO" >/dev/null
git -C "$FAKE_REPO" config user.name 'Script Test'
git -C "$FAKE_REPO" config user.email 'scripts@example.test'
git -C "$FAKE_REPO" remote add origin "$REMOTE"
printf 'seed\n' > "$FAKE_REPO/seed.txt"
git -C "$FAKE_REPO" add seed.txt
git -C "$FAKE_REPO" commit -m 'seed commit' >/dev/null
git -C "$FAKE_REPO" push -u origin main >/dev/null 2>&1
printf 'ahead\n' >> "$FAKE_REPO/seed.txt"
git -C "$FAKE_REPO" commit -am "today docs sync test" >/dev/null
mkdir -p "$FAKE_REPO/scripts" "$FAKE_REPO/bin" "$TEST_ROOT/vault/Projects/AYC" "$TEST_ROOT/config"
cp "$ROOT/scripts/lib.sh" "$ROOT/scripts/doc-sync.sh" "$FAKE_REPO/scripts/"
cat > "$FAKE_REPO/bin/ayc.mjs" <<'STUB'
#!/bin/sh
[ "${1:-}" = doctor ]
STUB
chmod +x "$FAKE_REPO/bin/ayc.mjs"
printf '## Older date\n- old\n' > "$TEST_ROOT/vault/Projects/AYC/AYC Log.md"
printf 'Project note\nLast synced: 2000-01-01 00:00\n' > "$TEST_ROOT/vault/Projects/AYC/AYC.md"
cp "$TEST_ROOT/vault/Projects/AYC/AYC Log.md" "$TEST_ROOT/log.before"
cp "$TEST_ROOT/vault/Projects/AYC/AYC.md" "$TEST_ROOT/note.before"
REMOTE_HEAD_BEFORE="$(git --git-dir="$REMOTE" rev-parse refs/heads/main)"
OUTPUT="$(HOME="$TEST_ROOT/home" AYC_ENV_FILE="$TEST_ROOT/config/missing" AYC_VAULT_DIR="$TEST_ROOT/vault" bash "$FAKE_REPO/scripts/doc-sync.sh" --dry-run)"
printf '%s\n' "$OUTPUT" | grep -q 'DRY RUN 1/3: would push main' || fail 'doc-sync dry-run push step'
printf '%s\n' "$OUTPUT" | grep -q 'DRY RUN 2/3: would append today' || fail 'doc-sync dry-run log step'
printf '%s\n' "$OUTPUT" | grep -q 'DRY RUN 3/3: would set Last synced' || fail 'doc-sync dry-run timestamp step'
cmp -s "$TEST_ROOT/log.before" "$TEST_ROOT/vault/Projects/AYC/AYC Log.md" || fail 'doc-sync dry-run changed log file'
cmp -s "$TEST_ROOT/note.before" "$TEST_ROOT/vault/Projects/AYC/AYC.md" || fail 'doc-sync dry-run changed project note'
REMOTE_HEAD_AFTER="$(git --git-dir="$REMOTE" rev-parse refs/heads/main)"
[ "$REMOTE_HEAD_BEFORE" = "$REMOTE_HEAD_AFTER" ] || fail 'doc-sync dry-run pushed to remote'
pass 'doc-sync --dry-run prints all three steps and leaves vault/remote unchanged'

# Start an HTTP fixture bound only to loopback, then exercise smoke.sh.
PORT_FILE="$TEST_ROOT/port"
REQUEST_LOG="$TEST_ROOT/requests.log"
node -e '
const http=require("node:http");
const fs=require("node:fs");
const server=http.createServer((req,res)=>{if(req.url==="/api/health"){res.setHeader("content-type","application/json");res.end(JSON.stringify({ok:true,db:"ok"}));}else if(req.url==="/"||req.url==="/c/physics-1"){fs.appendFileSync(process.argv[2],(req.headers["tailscale-user-login"]||"<none>")+"\n");res.end(req.url==="/"?"Ace Your Classes":"Physics 1");}else{res.statusCode=404;res.end("missing");}});
server.on("error",err=>{if(err.code==="EPERM"||err.code==="EACCES")process.exit(23);throw err;});
server.listen(0,"127.0.0.1",()=>{require("node:fs").writeFileSync(process.argv[1],String(server.address().port));});
' "$PORT_FILE" "$REQUEST_LOG" &
SERVER_PID=$!
for _ in $(seq 1 50); do [ -s "$PORT_FILE" ] && break; sleep 0.1; done
if [ -s "$PORT_FILE" ]; then
  mkdir -p "$TEST_ROOT/fake-bin"
  cat > "$TEST_ROOT/fake-bin/tailscale" <<'TS'
#!/bin/sh
[ "${1:-}" = serve ] && [ "${2:-}" = status ] && { printf 'https://magic-name.ts.net:8443\n'; exit 0; }
exit 1
TS
  chmod +x "$TEST_ROOT/fake-bin/tailscale"
  if PATH="$TEST_ROOT/fake-bin:$PATH" AYC_ENV_FILE="$TEST_ROOT/config/missing" AYC_OWNER_EMAIL='owner@example.test' bash "$ROOT/scripts/smoke.sh" "http://127.0.0.1:$(cat "$PORT_FILE")"; then
    pass 'smoke.sh against loopback fixture'
  else
    fail 'smoke.sh against loopback fixture'
  fi
  grep -Fq 'owner@example.test' "$REQUEST_LOG" || fail 'smoke.sh owner-header path did not send Tailscale-User-Login'
  if (unset AYC_OWNER_EMAIL; PATH="$TEST_ROOT/fake-bin:$PATH" AYC_ENV_FILE="$TEST_ROOT/config/missing" bash "$ROOT/scripts/smoke.sh" "http://127.0.0.1:$(cat "$PORT_FILE")"); then
    pass 'smoke.sh against fixture with empty owner-header array'
  else
    fail 'smoke.sh against fixture with empty owner-header array'
  fi
  grep -Fq '<none>' "$REQUEST_LOG" || fail 'smoke.sh no-header path unexpectedly sent Tailscale-User-Login'
else
  printf 'SKIP smoke.sh loopback fixture: sandbox did not allow binding to 127.0.0.1\n'
fi
