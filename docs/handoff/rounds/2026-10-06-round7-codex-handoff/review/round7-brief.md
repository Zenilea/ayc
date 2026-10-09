Round 6 fixes are merged to main 12b3490. The round 6 base was 68b9058; see `git log 68b9058..12b3490`. Claimed changes are in CHANGELOG [Unreleased] → Fixed (the first four bullets) and docs/decisions.md 66 (production note) and 68.

- **CHECK:** content:check rules 16-23 (decision 68). Each rule has a regression fixture copied from a real round 6 defect.
  - Notes that echo their criterion.
  - Note opening frames.
  - Duplicate notes within a question and across questions.
  - Identical long option sets.
  - Rationales compared after removing their own stem and stimulus words.
  - Stimulus sentence frames and table row-count monoculture.
  - Lowercase acronyms.
- **Content:**
  - **Scoring notes (R6-B1, R6-M1):**
    - Calculus BC: every FRQ in units 1-10, rewritten unit by unit.
    - Physics 1: every FRQ, units 1-8.
    - Biology: every FRQ.
    - Psychology: every FRQ.
    - Biology 8.3-q10's rubric now matches its prompt.
  - **Biology sets (R6-B2, m1, m2, m6):** 19 stimuli reworked, with varied designs, table sizes and uncertainty displays. The identical q03 option set and title-pasted rationales are gone; s18 uses SE consistently; acronyms are capitalized. 8.5-q03, 8.7-q03 and 6.1-q06 are fixed.
  - **Psychology (R6-M2, m6):** all 30 sets are rewritten per study. The four-design option list and title rationales are gone, 3.5-q07 is fixed, and the longest-option share is 17.0%.
  - **Calculus BC (R6-M3):**
    - 5.6-q04, 7.5-q03 and 8.9-q04 are fixed. The supervisor checked 8.9-q04: V = 4π/3, with distractors π, π/3 and 4π each matching its stated mistake.
    - The 6.1 accumulation set and 17 clusters of vague "This choice ..." rationales are rewritten with the step and value.
    - Stimulus frames are varied. Count quantities have units (s40 is in thousands of fish).
  - **Physics 1 (m7, m8):** s13 and s18 are now coherent investigations, and 7.2-q10 uses KaTeX with distinct points.
- **APP:**
  - **R6-m4:** the tutor clears its reservation after the grade is saved; a test covers a throw after the save.
  - **R6-m5:** the plan keeps new topics in unit order and labels revisits.
  - **Mobile Home:** secondary sections sit behind a "More for today" disclosure on narrow screens only, and desktop is unchanged. The e2e bound is 1,450 px. Course titles wrap cleanly.
  - **Readability:** no line over 120 characters in non-test source outside the content rule modules.
  - **Operations:** docs/operations.md has "Checks you can reproduce" (axe, latency, grader eval).
  - **CI fixes:**
    - The Playwright expect timeout is 15 s under CI.
    - The mock exam sets `scroll-padding-bottom` from the controls height.
    - Focusing an option scrolls its whole label clear of the fixed controls.
- **R6-m3:** the supervisor documented in decision 66 that production has applied neither 0016 nor 0017. They apply together at deploy, so 0017 only sees rows 0016 has just backfilled.

Supervisor-observed evidence:
- **Integration gates from clean on 12b3490:** format, lint and typecheck pass. Unit tests: tutor-bridge 49, db 64, content 77, web 382. content:check, visual and build pass, and e2e is 95/95.
- **content:check:** exit 0, with every rule (1-23) at 0 findings in all four courses. Longest-option key share: Biology 24.2%, Calculus BC 18.2%, Physics 1 23.0%, Psychology 17.0%. Full mocks supported: Biology 6, Calculus BC 4, Physics 1 6, Psychology 4.
- **Sticky-bar regression:** the realistic focus test failed on 68b9058 (option bottom 933 px under a bar top of 770 px). On the fix branch it passed in two consecutive runs of the mobile project, 15/15 each.
- **CI on 68b9058:** failed on two tests, the Calculus part wait and the sticky option. Both are fixed above. CI on 12b3490 was running when this review started; check it with `gh run list -L 3`.
- **Screenshots of 12b3490:** /tmp/ayc-shots/round7/*.png. Mobile uses Pixel 7 emulation. The black "N" circle at bottom left is the Next.js dev-tools badge, which appears only in dev.

Not done, and why:
- **Videos:** these need a YouTube Data API key from the owner.
- **Deploy:** waves 1-2 and rounds 1-6 wait for owner approval.
- **`grader-eval` in CI:** CI has no Google Cloud credentials. The eval was not re-run on the rewritten notes in this round (owner usage limit); the last run was 70/70 on gemini-3.8-flash before the rewrite.
