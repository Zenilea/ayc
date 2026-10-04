#!/bin/bash
set -euo pipefail

# The bridge is the only process that holds the ChatGPT plan token, so its port must
# not collide with anything else, and it must never be told to listen off loopback.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BRIDGE_SRC="$ROOT/apps/tutor-bridge/src"

fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }

# The API proxy and the OAuth callback must be on different ports: another tool on
# this machine may already want the callback port, which is why it is not 8791.
grep -Fq 'AYC_BRIDGE_API_PORT' "$BRIDGE_SRC/config.ts" || fail 'bridge has no API port setting'
grep -Fq 'AYC_BRIDGE_LOGIN_PORT' "$BRIDGE_SRC/config.ts" || fail 'bridge has no login port setting'
grep -Fq "apiPort: int(env, 'AYC_BRIDGE_API_PORT', 8791)" "$BRIDGE_SRC/config.ts" || fail 'bridge API port default changed unexpectedly'
grep -Fq "loginPort: int(env, 'AYC_BRIDGE_LOGIN_PORT', 8792)" "$BRIDGE_SRC/config.ts" || fail 'bridge login port default changed unexpectedly'

if grep -Fq '8790' "$BRIDGE_SRC/config.ts"; then
  fail 'the bridge must not default to the production web port'
fi

# The host is not configurable. A proxy for a paid plan must never be told to listen
# on a routable interface, so there should be no environment variable for it at all.
if grep -Eq 'AYC_BRIDGE_(HOST|BIND)' "$BRIDGE_SRC/config.ts"; then
  fail 'the bridge host must not be configurable'
fi
grep -Fq "host: '127.0.0.1'" "$BRIDGE_SRC/config.ts" || fail 'the bridge must bind 127.0.0.1'

printf 'PASS tutor bridge ports stay off production and off routable interfaces\n'