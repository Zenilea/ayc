<task>
Create `scripts/footprint.sh`, the one command that reports AYC's disk use on this Mac Mini (macOS, APFS), plus its test. This is Work Item W-001 of docs/plans/0002-bounded-disk-footprint.md. Read that plan's W-001 block and docs/decisions/0002-bounded-disk-footprint.md and 0005-disk-budget-metric.md first.

Background: Finder, `du` and Storage settings count APFS clones (pnpm's node_modules, `cp -c` copies) at full size. The real cost is the APFS "private size" of each file: the bytes that are not shared with any other file, which is what deleting that file alone would free. The script reports both numbers side by side, plus free disk space.

Measurement rules (verified on this machine with /usr/bin/python3 3.9.6):
- Real size of a file = getattrlist(path, &attrlist, buf, size, FSOPT_ATTR_CMN_EXTENDED | FSOPT_NOFOLLOW) with attrlist.bitmapcount = ATTR_BIT_MAP_COUNT (5), commonattr/volattr/dirattr/fileattr = 0, forkattr = ATTR_CMNEXT_PRIVATESIZE (0x00000008). FSOPT_ATTR_CMN_EXTENDED is 0x00000020, FSOPT_NOFOLLOW is 0x00000001. The buffer starts with a u_int32_t length followed by an off_t (int64) private size. Use ctypes on libc; struct attrlist is {u_short bitmapcount; u_int16_t reserved; u_int32_t commonattr, volattr, dirattr, fileattr, forkattr}. On a file that was cloned with `cp -c` the attribute is 0 for BOTH the source and the clone, and for a hardlink it is the same shared value, so it is exactly "unshared bytes".
- Shown size of a file = st_blocks * 512 from os.lstat, which is what `du` and Finder count.
- Walk each target with os.walk(followlinks=False); use lstat; never follow symlinks (a symlink counts only its own blocks); count a hardlinked inode once per target using (st_dev, st_ino) for entries with st_nlink > 1; include directories' own blocks. Entries that disappear or cannot be read (ENOENT, EACCES, EPERM) are counted in a `skipped` number and do not abort the run. If getattrlist fails with ENOTSUP, EINVAL or similar on a regular file, stop with exit code 2 and a message that real size needs APFS.
- Do not shell out per file. The default run over the main checkout (hundreds of thousands of files in node_modules) must finish within about 2 minutes. Reading is the only filesystem access; the script never creates, modifies or deletes anything outside its own stdout/stderr.
- Free space: os.statvfs on the main checkout (free = f_bavail * f_frsize, size = f_blocks * f_frsize).

Interface:

    Usage: bash scripts/footprint.sh [--json] [--target <path>]... [-h|--help]

Default targets, in this order, with these labels:
1. `main checkout`: the repository root, resolved from the script's own location (see repo_root in scripts/lib.sh; source lib.sh like scripts/wt-prune.sh does).
2. `worker worktrees`: ${AYC_WT_DIR:-$HOME/Projects/ayc-wt}
3. `production checkout`: ${AYC_DEPLOY_DIR:-$HOME/Projects/ayc-deploy} (measured only, never modified)
4. `run logs`: ${AYC_DATA_DIR:-$HOME/.local/share/ayc}/logs
5. `pnpm store`: ${AYC_PNPM_STORE:-$HOME/Library/pnpm/store}. Never invoke pnpm to find it.
`--target <path>` may repeat; when given, the given paths replace the default list and each label is the path as given. A missing target is reported as missing with zero sizes and does not fail the run.

Text output (default): a header line with the local date and time, one row per target with label, path, shown GB, real GB, file count and `(missing)` or `(N skipped)` where relevant, a total row, and a final line with the main checkout's volume size and free space. GB means 10^9 bytes, two decimals, which is Finder's unit; say so in --help. --help must also explain in one or two sentences what shown and real mean.

JSON output (--json), one object on stdout, for the later footprint guard to consume:
{"generated_at": "<ISO 8601 local time>", "targets": [{"label": "...", "path": "...", "exists": true, "shown_bytes": 0, "real_bytes": 0, "files": 0, "skipped": 0}], "total_shown_bytes": 0, "total_real_bytes": 0, "disk": {"path": "<main checkout>", "size_bytes": 0, "free_bytes": 0}}

Exit codes: 0 success (including missing targets), 1 usage error, 2 measurement unsupported.

Implementation constraints: bash that runs under macOS /bin/bash 3.2 (no associative arrays, no mapfile, no ${var,,}); the measurement in Python run as `/usr/bin/python3 -I` fed by a quoted heredoc (or `python3 - "$@" <<'PY'`), so nothing is installed and no Node or pnpm is used. Use `set -euo pipefail`, `log` and `die` from scripts/lib.sh, and the style of scripts/wt-prune.sh.
</task>

<scope>
Create scripts/footprint.sh and scripts/test/footprint.sh. Edit scripts/test/run.sh only to add `bash "$ROOT/scripts/test/footprint.sh"` right after the wt-prune.sh line. Touch nothing else. Do not run pnpm, pnpm exec or any pnpm script, and do not run node. Do not commit.
</scope>

<acceptance_criteria>
1. `bash scripts/footprint.sh` on this machine prints the table for the five default targets and the free-space line and exits 0; `bash scripts/footprint.sh --json | /usr/bin/python3 -m json.tool` parses.
2. scripts/test/footprint.sh prints `SKIP footprint: needs macOS APFS` and exits 0 when `uname -s` is not Darwin or when `cp -c` fails in its temp directory (the CI runner is Ubuntu, so this matters). Otherwise it builds this fixture under a mktemp directory: `outside/source` (4 MiB from /dev/urandom), `tree/clone` made with `cp -c outside/source tree/clone`, `tree/unique` (2 MiB from /dev/urandom), `tree/sub/link-a` (1 MiB from /dev/urandom) hardlinked to `tree/sub/link-b`, and a symlink `tree/sym` pointing at outside/source. It runs `bash scripts/footprint.sh --json --target "$T/tree" --target "$T/absent"` and asserts, parsing the JSON with /usr/bin/python3: the tree target exists; the absent target has exists false and zero sizes; tree shown_bytes is within 5% of 7 MiB (the clone at full size, the hardlink once); tree real_bytes is within 5% of 3 MiB (the clone contributes nothing); files is at least 4; shown_bytes is within 5% of `du -sk "$T/tree"` times 1024. It also runs the text mode on the same targets and asserts the output names the absent target as missing and contains a free-space line, and it asserts that the fixture's file list (find | sort) is identical before and after both runs. Each assertion uses the fail/pass helpers like scripts/test/wt-prune.sh.
3. scripts/test/run.sh calls the new test after wt-prune.sh.
4. `bash -n` passes on both new scripts, and `bash scripts/test/footprint.sh` passes here.
5. Everything the script needs exists on a stock macOS install plus the repo: bash 3.2 and /usr/bin/python3 3.9. No new dependencies, no files written anywhere by footprint.sh.
</acceptance_criteria>

<verification_loop>
Run, in this order, and fix anything that fails:
- bash -n scripts/footprint.sh scripts/test/footprint.sh scripts/test/run.sh
- bash scripts/test/footprint.sh
- bash scripts/footprint.sh --help
- time bash scripts/footprint.sh --json | /usr/bin/python3 -m json.tool > /dev/null
- bash scripts/footprint.sh
If the sandbox denies reading a default target under $HOME, say so in the report instead of changing the target list.
</verification_loop>

<action_safety>
Preserve unrelated work and uncommitted changes in this checkout (docs/plans has an in-progress edit; leave it). No destructive commands, no deletions outside your own mktemp directories, no pnpm, no node, no network, no new dependencies, no git commits. footprint.sh is read-only by design; keep it that way.
</action_safety>

<output_contract>
Report, in under 300 words: outcome; changed files, one line each; each verification command with its exact result line (including the real `bash scripts/footprint.sh` table and the `time` result); remaining risks; blockers. No narrative.
</output_contract>
