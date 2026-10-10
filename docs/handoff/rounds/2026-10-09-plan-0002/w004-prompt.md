<task>
Give the content check a content-root option so a worker worktree that has no node_modules can be validated by the main checkout's installed tools. This is Work Item W-004 of docs/plans/0002-bounded-disk-footprint.md; read its block and docs/decisions/0004-content-worker-workspace.md first.

Today packages/content/bin/content-check.ts fixes its root at line 31 (`const root = fileURLToPath(new URL('../', import.meta.url))`) and derives `courses/` and `questions/` from it, so `packages/content/node_modules/.bin/tsx packages/content/bin/content-check.ts` always checks the checkout the script lives in. Content workers will instead run, from their own worktree with no node_modules:

    /Users/adhitya/Projects/ayc/packages/content/node_modules/.bin/tsx /Users/adhitya/Projects/ayc/packages/content/bin/content-check.ts --root /Users/adhitya/Projects/ayc-wt/<round>-<name>/packages/content

Required behaviour:
- `--root <dir>` sets the content package directory to check: `<dir>/courses` and `<dir>/questions` are used in place of the script-relative ones. `<dir>` may be given relative to the current directory; resolve it to an absolute path. If `<dir>/courses` is not a directory, print `content-check: --root <dir> has no courses directory` to stderr and exit 2 before checking anything. `--root=<dir>` is accepted as the same thing. `--help` prints one short usage block and exits 0. Any other argument prints the usage to stderr and exits 2.
- Without `--root`, behaviour is byte-for-byte what it is now (same root, same messages, same exit codes), so CI's `pnpm content:check` is unchanged.
- Messages that print file paths keep using `path.relative(process.cwd(), file)` as they do now; with `--root` pointing outside the current directory they will show `../` paths, which is fine.
- Put the argument parsing in a small exported function in `packages/content/src/content-root.ts`, for example `resolveContentRoot(argv: string[], defaultRoot: string): { root: string } | { error: string } | { help: true }`, so it has a unit test; the bin stays a thin caller.

Tests:
1. `packages/content/test/content-root.test.ts` (vitest, same style as the neighbouring tests): default root when argv is empty; `--root x` and `--root=x` resolve to absolute paths; a missing value and an unknown flag are errors; `--help` is help.
2. `scripts/test/content-check-root.sh` (bash, using the fail/pass helpers like scripts/test/wt-prune.sh): if `packages/content/node_modules/.bin/tsx` does not exist, print `NOTE content-check root test skipped: tsx is not installed` and exit 0 (the test runner must still pass on a checkout without node_modules). Otherwise build a fixture under mktemp with one course that is deliberately broken: copy `packages/content/courses/physics-1/course.yaml` into `$FIXTURE/courses/physics-1/course.yaml` and create `$FIXTURE/courses/physics-1/units/1/topics/1.1.yaml` containing an object that violates TopicSchema (for example a topic with `id: "1.1"` and no `title`; check src/schema.ts for a field that is required), and an empty `$FIXTURE/questions` directory. Run the main checkout's tsx on the main checkout's bin with `--root "$FIXTURE"` from a directory that is not the repo (cd into the mktemp directory first). Assert: the exit status is non-zero; stderr or stdout mentions the fixture's course (`physics-1`) and the fixture path or the topic file, and does not mention a path inside the repository's own `packages/content/courses`. Then assert that `--root "$FIXTURE/absent"` exits 2 with the `has no courses directory` message, and that `--help` exits 0. Do not run the full check on the real content inside this test; the existing CI step already does that.
3. Add `bash "$ROOT/scripts/test/content-check-root.sh"` to scripts/test/run.sh right after the footprint.sh line (or after wt-prune.sh if footprint.sh is not there).

Keep the diff to content-check.ts small: replace the fixed root with the resolved one and add the argument handling at the top; do not reorder or reformat the rest of the file. Match the repository's Prettier style (2-space indent, single quotes, trailing commas, 80-column wrapping as in neighbouring code) because CI runs `prettier --check`; you cannot run Prettier here, so copy the formatting of surrounding code carefully.
</task>

<scope>
packages/content/bin/content-check.ts, packages/content/src/content-root.ts (new), packages/content/test/content-root.test.ts (new), scripts/test/content-check-root.sh (new), scripts/test/run.sh (one added line). Nothing else. Do not touch courses/ or questions/ content, package.json files, or the lockfile. Do not run pnpm, pnpm exec, or any pnpm script. You may run node and the tsx binary under packages/content/node_modules/.bin directly. Do not commit.
</scope>

<acceptance_criteria>
1. From packages/content, `node_modules/.bin/tsx bin/content-check.ts` behaves exactly as before: exits 0 on the current content and prints the same final `4 courses, 31 units, 249 topics, 2872 questions` line.
2. `node_modules/.bin/tsx bin/content-check.ts --root /nonexistent` exits 2 with the `has no courses directory` message and checks nothing.
3. `bash scripts/test/content-check-root.sh` passes here, and prints the NOTE and exits 0 when the tsx binary is absent (verify by running it with a temporary PATH-independent condition, e.g. temporarily pointing the script at a missing path via an environment override you add, such as `AYC_TSX` defaulting to the real binary).
4. `node_modules/.bin/tsx ../../node_modules/.bin/vitest` is not available; instead run vitest through `packages/content/node_modules/.bin/vitest run test/content-root.test.ts` if that binary exists; if it does not, say so and I will run the suite.
5. `bash -n` passes on every shell script you touched.
</acceptance_criteria>

<verification_loop>
From the repository root:
- bash -n scripts/test/content-check-root.sh scripts/test/run.sh
- (cd packages/content && node_modules/.bin/tsx bin/content-check.ts | tail -1)
- (cd packages/content && node_modules/.bin/tsx bin/content-check.ts --root /nonexistent; echo "exit $?")
- (cd packages/content && node_modules/.bin/tsx bin/content-check.ts --help; echo "exit $?")
- bash scripts/test/content-check-root.sh
- ls packages/content/node_modules/.bin/ and run vitest on the new test if a vitest binary is there.
Fix anything that fails and rerun.
</verification_loop>

<action_safety>
Preserve all unrelated uncommitted changes in the checkout. No deletions outside your mktemp directories, no pnpm, no network, no new dependencies, no commits, no edits to content data.
</action_safety>

<output_contract>
Report in under 300 words: outcome; changed files, one line each; each verification command with its exact result line; whether vitest ran; remaining risks; blockers.
</output_contract>
