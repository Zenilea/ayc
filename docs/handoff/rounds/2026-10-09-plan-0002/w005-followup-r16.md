<task>
`pnpm exec ayc doctor` fails with `Command "ayc" not found` in both checkouts (pnpm 12.8.1 does not link the root package's own `bin` into `node_modules/.bin`). The CLI itself works: `node bin/ayc.mjs doctor` passes every check. Make the documented command work again and keep it working.
</task>
<scope>
Edit only: `package.json` (root), `docs/operations.md`, `scripts/test/run.sh`, `CHANGELOG.md`. Do not change `bin/ayc.mjs`, `scripts/backup.sh`, `scripts/doc-sync.sh` or any test that already calls `bin/ayc.mjs` directly.
</scope>
<acceptance_criteria>
1. Root `package.json` gains a script `"ayc": "node bin/ayc.mjs"` placed next to the other scripts, so `pnpm ayc doctor`, `pnpm ayc backup --dir <dir>` and `pnpm ayc restore ...` all forward their arguments to the CLI (pnpm appends extra args to script commands).
2. Every `pnpm exec ayc ...` in `docs/operations.md` (lines 223, 226, 227, 247, 248) becomes `pnpm ayc ...` with the same arguments. Nothing else in the file changes. Prose that says `ayc doctor` without `pnpm exec` stays as it is.
3. `scripts/test/run.sh` gains two assertions right before the existing `run-web.sh must export HOSTNAME` check: (a) `grep -Fq '"ayc": "node bin/ayc.mjs"' "$ROOT/package.json" || fail 'root package.json must define the ayc script'`, (b) `if grep -Fq 'pnpm exec ayc' "$ROOT/docs/operations.md"; then fail 'docs must not use pnpm exec ayc (pnpm 12 does not link the root bin)'; fi`, followed by one `pass 'ayc CLI is reachable through pnpm ayc and the docs use it'`.
4. `CHANGELOG.md` gets one bullet in the current unreleased section: `pnpm ayc <command>` replaces `pnpm exec ayc`, which pnpm 12 cannot resolve for the root package's own bin.
5. `bash -n scripts/test/run.sh` passes. `node_modules/.bin/prettier --check package.json docs/operations.md CHANGELOG.md` passes.
</acceptance_criteria>
<verification_loop>
Run `bash -n scripts/test/run.sh`, `node_modules/.bin/prettier --check package.json docs/operations.md CHANGELOG.md`, `grep -n 'pnpm exec ayc' docs/operations.md` (expect no output), `grep -n '"ayc":' package.json`. Do not run pnpm, pnpm exec, or any pnpm script. Do not run scripts/test/run.sh in your sandbox (it needs loopback sockets); the supervisor runs it.
</verification_loop>
<action_safety>
Preserve unrelated work. No new dependencies. Do not touch files outside scope.
</action_safety>
<output_contract>
Summarize changed files, the exact verification commands with result lines, and residual risks.
</output_contract>
