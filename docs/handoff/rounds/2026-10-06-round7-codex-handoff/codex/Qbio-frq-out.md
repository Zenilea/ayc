Completed the Biology FRQ stem and rubric pass. **All 156 FRQs** now have scenario text of at least 120 characters. Untyped part/rubric count mismatches went from **69 to 0**; note-opening failures are **0**. Typed FRQ point totals are unchanged.

I also corrected the specifically flagged 7.6-q10 and 8.3-q10 notes. No in-scope findings remain unfixed.

**Commits**

- Units 1–2: `12e4387`, `396df86`, `099379a`
- Units 3–4: `7411743`
- Units 5–6: `ff6e588`, `740276d`, `4da3239`, `28fd89a`
- Units 7–8: `fe05118`, `a28c6ff`

Changed files are Biology question JSON files across units 1–8. The worktree is clean.

**Verification**

- DB and tutor-bridge builds: passed.
- `pnpm format`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`: passed.
- DB tests: 14 files, 64 tests passed.
- Content tests: 17 files, 77 tests passed.
- Web tests: 61 files, 382 tests passed.
- Biology content check: passed; all 4 courses checked.
- Visual-pattern check: passed.
- `git diff --check`: passed.
- Client import graph inspection: 29 client entry files and 42 transitive files checked; no prohibited imports found.
- Playwright could not start because the sandbox denied binding to `127.0.0.1:8795` (`EPERM`). The supervisor will need to run e2e.

One initial parallel test run failed when typecheck rebuilt package output concurrently with tests. I rebuilt the packages and reran the tests sequentially; all passed.