Updated only [scripts/test/wt-prune.sh](/Users/<owner>/Projects/ayc/scripts/test/wt-prune.sh): added the non-Darwin APFS skip and explicit `FAIL` messages for fixture path and commit lookups, including `IN_USE_PHYSICAL`.

Verification:

- `/bin/bash -n scripts/test/wt-prune.sh` — exit 0.
- `/bin/bash scripts/test/wt-prune.sh | grep -c '^PASS'` — `48`.
- Linux `uname` shim check — `SKIP wt-prune: needs macOS APFS (case-insensitive paths, BSD stat)`.
- `/bin/bash scripts/test/run.sh | tail -3` — runner failed at `content-check-root`: `FAIL fixture failure did not mention physics-1`; tsx CLI hit an IPC socket `EPERM`.

Residual risk: the full runner remains blocked by that sandbox socket failure, outside this test-only change.