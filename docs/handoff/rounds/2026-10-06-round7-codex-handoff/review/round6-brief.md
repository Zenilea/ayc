Round 5 fixes are merged to main. The round 5 base was fb087d1; see `git log fb087d1..main`. Claimed changes are in CHANGELOG [Unreleased] → Fixed (first eight bullets) and docs/decisions.md 64-67.

- **FLOW:**
  - **R5-B1:** The mock taker is keyed by `${exam.id}:${partIndex}`. The e2e `calculus-mock-exam.spec.ts` has "full mock MCQ part changes" and "full mock FRQ part changes" tests, each starting from the last question of Part A.
  - **R5-M3:** The tutor's `grade_frq` tool refunds with `reservedAt` on every failure path.
  - **R5-M5:** `requiredMockStimulusSets` enforces `minSets`, scaled to part length.
  - **R5-m2:** A failed mock grade always ends as `failed`.
  - **R5-m3:** An expired part chains the next deadline from the old deadline.
  - **R5-m1:** 0016 is restored byte-for-byte to de8e0ba, and `0017` corrects the backfilled windows, with a migrations test.
  - The CI wait on the report heading is fixed.
  - The submit response schema is a discriminated union.
- **UI:**
  - **R5-m5:** Home labels the notebook count apart from questions due.
  - **R5-m7:** Search snippets break on word boundaries, with a single ellipsis.
  - **R5-m9 and R5-m4:** The plan keeps unit order and has a 365-day bound and an exam-date guard (`apps/web/src/lib/plan-budget.ts`). Unfitted work is reported.
  - The mobile sticky bar has bottom padding, and an e2e asserts the last option is not overlapped.
  - Keyboard hint and toggle specs are non-vacuous (the element exists, then display none or hidden on Pixel 7).
  - Axe failures print one line per violation and write a JSON summary.
- **CHECK:** content:check has rules 11-15 (decision 64). The rule 12 stem skeleton removes the linked stimulus's own words, plus there is a set-sequence rule, and the longest-option limit is now 25%.
- **Content:**
  - **Biology:** The 23 templated sets are rewritten as distinct experiments (B3, including the water stimulus), with set questions across varied science practices. Repeated rationales are removed, m6 (5.3-q17 chi-square) is done, and the longest option is the key in 23.3% of MCQs.
  - **Psychology:** B2 (every AAQ and EBQ note is study-specific), M1 (3.4-q12), and M7 (set stems and rationales). The longest option is the key in 25.0%.
  - **Calculus BC:** M4 and m6:
    - the calculator items are rebuilt, at most 4 significant digits in givens, Unit 1 has 10 varied items, and no unit has more than 10;
    - 9.8-q13 is fixed (A 1.640, B 2.252, D 1.126; the supervisor computed these);
    - no table-derivative clones;
    - 10.12-q12 (d) is a Lagrange error bound.
  - **Physics 1:** 8.4-q12 is at three significant figures, and copied notes are removed.
- **Docs:**
  - docs/performance.md (latency);
  - docs/security.md "Secret scan" section;
  - decisions 64-67;
  - CHANGELOG.

Supervisor-observed evidence:
- **R5-B1 regression:** The new calculus-mock-exam spec run against fb087d1 (product code untouched) failed both part-change tests ("Question 1 of 6" not found). On the fixed branch all 4 tests in that file passed.
- **Integration gates from clean:** see the gate results below (filled in by the supervisor before launch).
- **content:check:** exit 0 on the integrated tree, with every rule at 0 findings in all four courses. Full mocks supported: Biology 6, Calculus BC 4, Physics 1 6, Psychology 4.
- **Long lines:** 0 non-string code lines over 120 characters in tracked ts, tsx and mjs (measured with string literals stripped). 87 raw lines are over 120 because of long string literals.
- **Secret scan:** 0 matches in tracked files, git history, and the built static and standalone bundles. Commands are recorded in docs/security.md.
- **Latency (round 5, unchanged routes):** answer p95 4 ms, submit p95 3 ms.
- **Live grader eval (round 5):** 70/70 on gemini-3.8-flash via Vertex.
- **Screenshots of the new main:** /tmp/ayc-shots/round6/*.png. Mobile uses Pixel 7 emulation. Full-page mobile shots grow the viewport instead of using Playwright's fullPage capture, because fullPage resets touch emulation.

Not done, and why:
- **Videos:** these need a YouTube Data API key from the owner.
- **Deploy:** waves 1-2 and rounds 1-5 wait for owner approval.
- **`grader-eval` in CI:** CI has no Google Cloud credentials, so it is run by hand.
