#!/bin/bash
set -euo pipefail

# The nightly backup has to go through the running app, because the web process owns
# the embedded database. This guards the two ways that can silently go wrong: the job
# opening the database itself, and it being wired to nothing at all.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_SCRIPT="$ROOT/scripts/backup.sh"
PLIST="$ROOT/launchd/ai.ayc.backup.plist.tmpl"

fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }

[ -f "$BACKUP_SCRIPT" ] || fail 'scripts/backup.sh is missing'
[ -f "$PLIST" ] || fail 'the backup LaunchAgent template is missing'

grep -Fq '/api/backup' "$BACKUP_SCRIPT" || fail 'the nightly backup does not go through the running app'
grep -Fq 'ayc.mjs' "$BACKUP_SCRIPT" || fail 'the nightly backup has no offline fallback'
grep -Fq '"$AYC_BIN" backup --dir "$DEST"' "$BACKUP_SCRIPT" || fail 'the offline fallback does not invoke the overridable backup command'

grep -Fq 'ai.ayc.backup' "$ROOT/scripts/install.sh" || fail 'install.sh never installs the backup agent'
grep -Fq 'ai.ayc.backup' "$ROOT/bin/ayc.mjs" || fail 'ayc doctor does not consider the backup agent'

# The job must be scheduled, not merely installed.
grep -Fq 'StartCalendarInterval' "$PLIST" || fail 'the backup agent is never scheduled'

# doctor has to notice a backup that stopped happening, otherwise a nightly job that
# quietly died would go unreported for months.
grep -Fq 'A recent backup exists' "$ROOT/bin/ayc.mjs" || fail 'ayc doctor does not check backup freshness'

printf 'PASS nightly backup runs through the running app and is checked by doctor\n'
