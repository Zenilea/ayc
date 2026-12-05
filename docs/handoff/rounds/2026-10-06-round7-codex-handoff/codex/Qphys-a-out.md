**The work is committed and the worktree is clean, but the task is incomplete.** The FRQ scoring-note rewrite remains outstanding in units 1–3, so none of those units meets the full acceptance criteria.

### Findings

- **Fixed — R7-m1:** Rebuilt stimuli s01–s03 as coherent investigations. Unlinked 2.2-q08 from s03 because it did not need the cart data. Reworked 2.5-q05 to derive the cart’s mass from s03’s measurements, bringing Physics 1 to the checker’s stimulus-use threshold.
- **Fixed — R7-M2:** Corrected 2.7-q01’s distractor rationale. Python arithmetic confirmed the normal force is 100 N, friction is 30 N, and `100 / 0.30 = 333.3`, not 33. The 33 N distractor is explained by dividing by 3.
- **Additional rationale fixes:** Replaced generic or mismatched explanations in 1.2-q08, 1.3-q05 and q11, 2.2-q06, 2.7-q04, 3.1-q01 and q05, and 3.5-q02 and q04. I made no final answer-key changes.

**Not fixed — scoring notes in units 1–3:** The bank still has 228 acceptable and 228 unacceptable notes; none were rewritten in this run. All 228 unacceptable notes still open with “I …”; 190 contain semicolon clauses. I did not apply a bulk wording transformation because that would repeat the templating defect called out in the review. Individual rewrites remain necessary.

### Commits and files

- `319e564` — `fix(content): repair physics 1 units 1-2`
- `d15cc7f` — `fix(content): correct physics 1 unit 3 rationales`

Changed files: [1.2.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/1.2.json), [1.3.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/1.3.json), [1.5.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/1.5.json), [2.2.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/2.2.json), [2.5.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/2.5.json), [2.7.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/2.7.json), [3.1.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/3.1.json), [3.5.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/3.5.json), and [stimuli.json](/Users/<owner>/Projects/ayc-wt/r7-Qphys-a/packages/content/questions/physics-1/stimuli.json).

### Verification

- `pnpm --filter @ayc/db build && pnpm --filter @ayc/tutor-bridge build` — passed.
- `pnpm format` — passed.
- `pnpm format:check` — passed.
- `pnpm lint` — passed.
- `pnpm typecheck` — passed.
- `pnpm --filter @ayc/db test` — 14 files, 64 tests passed.
- `pnpm --filter @ayc/content test` — final run: 17 files, 77 tests passed. An earlier run caught a tab character in a rationale; I corrected it before the passing run.
- `pnpm --filter @ayc/web test` — 61 files, 382 tests passed.
- `node --import tsx bin/content-check.ts` from `packages/content` — passed; no findings reported for Physics 1 units 1–3 or stimuli s01–s03.
- `python3 scripts/check-visual-patterns.py` — passed, 199 files scanned.
- `git diff --check` — passed.
- Python arithmetic checks — confirmed the corrected numerical rationales listed above.
- Final `git status --short` — clean; `git log --oneline main..HEAD` shows both commits.

Playwright and the client-to-server import inspection were not run; this change touched content files only. The main remaining risk is the unfinished scoring-note work, which still falls short of the requested review standard.