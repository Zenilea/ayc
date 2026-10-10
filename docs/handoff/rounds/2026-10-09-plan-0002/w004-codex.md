Implemented `--root <dir>` and `--root=<dir>`. The default content check still reports `4 courses, 31 units, 249 topics, 2872 questions`.

Changed files:

- [content-check.ts](/Users/adhitya/Projects/ayc/packages/content/bin/content-check.ts)
- [content-root.ts](/Users/adhitya/Projects/ayc/packages/content/src/content-root.ts)
- [content-root.test.ts](/Users/adhitya/Projects/ayc/packages/content/test/content-root.test.ts)
- [content-check-root.sh](/Users/adhitya/Projects/ayc/scripts/test/content-check-root.sh)
- [run.sh](/Users/adhitya/Projects/ayc/scripts/test/run.sh)

Verification:

- `bash -n scripts/test/content-check-root.sh scripts/test/run.sh` — exit 0.
- Default content check — `4 courses, 31 units, 249 topics, 2872 questions`.
- `--root /nonexistent` — `content-check: --root /nonexistent has no courses directory`; exit 2.
- `--help` — `Usage: content-check [--root <dir>] | --help`; exit 0.
- `bash scripts/test/content-check-root.sh` — all three PASS lines.
- `AYC_TSX=/nonexistent bash scripts/test/content-check-root.sh` — `NOTE content-check root test skipped: tsx is not installed`.
- `git diff --check` — exit 0.

Vitest did not run: its binary is absent. The added unit test is therefore unexecuted here. Initial tsx runs hit sandbox socket restrictions; the requested runtime checks passed when run with the required local socket access.