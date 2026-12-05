Outcome: Added the `ai.ayc.footprint` LaunchAgent loaded check after backup and documented it in `ayc doctor` operations notes. Qualified the existing `AbortSignal` reference through `globalThis` to satisfy ESLint.

Changed files: `bin/ayc.mjs`, `docs/operations.md`.

Verification:

- `node bin/ayc.mjs --help` — exit 0; usage printed.
- `node_modules/.bin/eslint bin/ayc.mjs` — exit 0.
- `node_modules/.bin/prettier --check bin/ayc.mjs docs/operations.md` — exit 0; all matched files use Prettier style.

Commit: `94fbaec29c8dcd0a6d4b3f018146b510227392cf` (`cli: ayc doctor reports the ai.ayc.footprint LaunchAgent`).

Report saved to [code-doctor.md](/Users/<owner>/Projects/ayc/docs/handoff/rounds/2026-10-10-trial/code-doctor.md).