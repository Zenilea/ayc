## Fixed

- **R7-M1:** Rewrote the mismatched outcome rationales and the repeated or garbled rationale frames across Psychology. The “overall well-being” and “outcome used to compare participants or conditions” phrases each went from **8 and 18 occurrences to 0**. No answer keys changed.
- **R7-B2:** Repaired the Psychology scoring notes, including the 31 lowercase starts, first-person openings, incorrect unacceptable examples, criterion echo, and the fragment in 3.5-q10. Lowercase notes and first-person note openings each went from **31 and 26 to 0**.
- Rewrote the repeated generalizability rationale frame: **18 occurrences to 0**. The required fictional-study disclosure remains intact.
- Longest-option keys are **17.0%** of Psychology MCQs; the bank supports **4 full mocks**.

## Changed files

Rationale or scoring-note edits are in the Psychology topic JSONs for units **1.1–1.6, 2.1–2.8, 3.1–3.9, 4.1–4.7, and 5.1–5.5**. The audit confirmed no answer keys, stems, options, or rubric criteria changed.

## Commits

- `84efe35` Unit 1
- `66f39de` Unit 2
- `11420a1` Unit 3
- `c84e89a` Unit 4
- `4fc2025` Unit 5

The worktree is clean.

## Verification

- DB and tutor-bridge builds: passed.
- `pnpm format` and `pnpm format:check`: passed.
- `pnpm lint` and `pnpm typecheck`: passed.
- DB tests: **14 files, 64 tests passed**.
- Content tests: **17 files, 77 tests passed**.
- Web tests: **61 files, 382 tests passed**.
- Psychology `content-check`: passed with **0 findings**; longest-key share **17.0%**, full mocks **4**.
- Visual-pattern check: passed, no banned patterns.
- `git diff --check`: passed.

The first parallel DB/content test run raced with package builds removing generated `dist` files. I rebuilt the packages and reran those tests sequentially; they passed.

**Remaining risk:** The round 7 checker rules being added by the parallel CHECK workstream were not yet in this worktree. Re-run those checks after that work is merged.