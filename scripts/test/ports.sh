#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WEB_PACKAGE="$ROOT/apps/web/package.json"
PLAYWRIGHT_CONFIG="$ROOT/apps/web/playwright.config.ts"

if grep -E '"(dev|e2e)"[[:space:]]*:[^,]*8790' "$WEB_PACKAGE"; then
  printf 'FAIL dev and e2e scripts must not use production port 8790\n' >&2
  exit 1
fi

if grep -Fq '8790' "$PLAYWRIGHT_CONFIG"; then
  printf 'FAIL Playwright config must not use production port 8790\n' >&2
  exit 1
fi

printf 'PASS dev and Playwright stay off production port 8790\n'
