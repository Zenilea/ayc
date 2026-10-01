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
node -e '
const http=require("node:http");
const server=http.createServer((req,res)=>{if(req.url==="/api/health"){res.setHeader("content-type","application/json");res.end(JSON.stringify({ok:true,db:"ok"}));}else if(req.url==="/"){res.end("Ace Your Classes");}else if(req.url==="/c/physics-1"){res.end("Physics 1");}else{res.statusCode=404;res.end("missing");}});
server.listen(0,"127.0.0.1",()=>{require("node:fs").writeFileSync(process.argv[1],String(server.address().port));});
' "$PORT_FILE" &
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
else
  printf 'SKIP smoke.sh loopback fixture: sandbox did not allow binding to 127.0.0.1\n'
fi
