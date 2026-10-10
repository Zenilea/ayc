Updated the four requested files:

- `package.json`: added the `ayc` script.
- `docs/operations.md`: changed the five `pnpm exec ayc` commands to `pnpm ayc`.
- `scripts/test/run.sh`: added the CLI-script and documentation assertions.
- `CHANGELOG.md`: added the unreleased note.

Verification:

- `bash -n scripts/test/run.sh` — exit 0.
- `node_modules/.bin/prettier --check package.json docs/operations.md CHANGELOG.md` — `All matched files use Prettier code style!`
- `grep -n 'pnpm exec ayc' docs/operations.md` — no output; exit 1 as expected.
- `grep -n '"ayc":' package.json` — `8:    "ayc": "node bin/ayc.mjs",` and the existing bin entry at line 36.
- `git diff --check` — exit 0.

I did not run pnpm or execute the CLI, as requested. No other residual risks identified.