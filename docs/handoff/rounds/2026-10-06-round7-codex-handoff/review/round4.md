# AYC round 4 review (de8e0ba against 97d4e1b)

Saved by the supervisor from the Opus reviewer's final message (the reviewer is read-only).

## 1. Verdict: BLOCK

The exam shell now matches the College Board format, but the questions inside it, and the code that moves between timed parts, do not hold up yet.
- **Shell is right.** Counts, minutes, Calc parts and calculator rules, FRQ types and points, and unit weights all match exam-format.md. Mocks now appear in the plan. The AI budget is a single atomic upsert.
- **Moving between timed parts is not safe to retry.** The submit request carries no part index. A retried or timer-repeated submit can skip the next part, or finish the whole Calculus exam.
- **Calculus Section I Part B is one template.** All 56 calculator MCQs are "use a graphing calculator to evaluate ∫…". 43 of the 56 are keyed A, and mock options are not shuffled.
- **Physics scoring notes are templated, which round 3 claimed it had fixed.** 36 of 64 typed criteria copy the criterion text, the "unacceptable" notes are machine negations, and one note gives the spring constant a wrong unit.
- **Content defects remain after the claimed "every MCQ audited" pass.** An ambiguous Physics key, a wrong Calc rationale, a Calc FRQ stem that gives away an answer, and a Bio stimulus that contradicts its own table.

## 2. Scores

| Dimension | R4 | R3 | Justification |
|---|---|---|---|
| Code quality | 6 | 6 | Atomic budget (`ai-budget.ts:33-50`) and `advanceMockExamPart` compare-and-swap are good. Moving between parts is not idempotent (B1). Budget is spent even when grading fails (M8). |
| Readability | 7 | 6 | Thin evidence. react-hooks and jsx-a11y lint are added. Largest source file is 397 lines (`mock-exam.ts`). Lint not run by the reviewer. |
| Modularity | 7 | 6 | Schema split into `schema-core` and `schema-study`; `tool-registry` and `tool-helpers` exist; saves are framework-free (`sequenced-saves.ts`). `mock-exam/page.tsx:124-142` still does part and section index arithmetic in the page. |
| Type safety | 7 | 5 | `git grep "json()) as\|as unknown as"` returns 0. `examPlan` is a nullable jsonb typed with `$type`. The submit schema (`api-schemas.ts:152`) has an optional `section` and no `partIndex`. |
| Tests | 6 | 6 | Ran: web 350/350, db 62/62, `content:check` exits 0. No test for a part transition when the timer expires, or for a retried submit. `content:check` passed templated notes and 56 near-identical items. |
| Security and privacy | 8 | 7 | One atomic reservation shared by practice, mock and tutor grading; tutor capped at 200. Failed grades still use up budget. The 0016 backfill restarts the window at `now()`. Secret-pattern grep returned nothing. |
| Performance | 7 | 7 | Thin evidence: nothing measured. Search is now grouped with "Show all" (`desktop-search.png`). |
| Accessibility | 6 | 6 | Thin evidence: no axe run. The keyboard hint still shows on Pixel 7 (`mobile-practice.png`). |
| UI visual quality | 6 | 6 | Progress bars are now the success colour (`desktop-home.png`). FRQ part labels ("a.") sit on their own line (`desktop-mock-in-progress.png`). Home is still a wall of identical tiles. |
| UI design | 6 | 6 | Review is simpler and the tutor's false error is gone. Home still has 4 identical "20 new, 0 due" tiles. |
| Navigation and IA | 6 | 6 | Mocks now appear in the plan (Oct 9 and Oct 12). Today is 184 minutes while Sat Oct 10 is 20 minutes. Every mock is labelled 90 minutes (`plan.ts:16`). |
| Mobile | 6 | 5 | Curate no longer overflows (390 px) and the timer is in the sticky bar. The keyboard hint still shows. |
| Copy and content | 4 | 5 | B2, B3 and M1-M6. Sample: 2 key or rationale defects in 32 MCQs; 1 stem gives away an answer and 1 is padded in 12 FRQs; 1 stimulus contradicts its table. |
| Exam fidelity | 6 | 4 | All four `course.yaml` files match exam-format.md. The content in those slots does not match the real exams (B2, M5, M6). |
| Feature completeness | 7 | 6 | Typed FRQs, stimulus sets, timed parts and scheduled mocks exist. Still 0 videos. |
| AI tutor and grading | 6 | 6 | Scoring notes cover 100% of FRQs (144/246/102/78), but Physics notes are 56% templated (B3). Graded FRQ feedback is generic (`desktop-practice-frq-graded.png`; thin evidence, probably the mock grader). |
| Docs and ops | 7 | 6 | Thin evidence. CHANGELOG and decisions updated; migration rehearsal test claimed (`migrations.test.ts` +169), not read. |
| Overall product | 6 | 5 | The structure is right. The owner would rehearse Calc Part B and grade Physics against content that does not match the real exams. |

## 3. Findings

### Blockers

**R4-B1. Moving between mock parts is not idempotent.**
- Where: `apps/web/src/app/api/mock-exams/[id]/submit/route.ts:28-56`, `MockExamTaker.tsx:143-150` and the clock effect just below it.
- Problem: the client sends only `{section}` and the server advances whatever part is current. Calc Part A and Part B share `section: 'mcq'` (Section II's two parts share `'frq'`), so the section check does not tell them apart. After a successful advance the client resets `submitted.current = false` and calls `router.refresh()`; the 1-second clock (`mock-exam-time.ts:32`) still holds the old, expired deadline, so it can call `submit()` again and advance the next part with no answers. A network retry after a successful advance does the same; on Calc Section II Part A it finishes the whole exam. The e2e (`calculus-mock-exam.spec.ts:10`) covers clicks only.
- Fix: add `partIndex` to `mockExamSubmitRequestSchema` and return 409 when it does not match the current part. On the client, keep `submitted` latched until the new part's props arrive. Add an e2e where the part's timer expires, plus a duplicate-POST route test.

**R4-B2. Calc Section I Part B is a single template.**
- Where: `packages/content/questions/calculus-bc/*.json`.
- Problem: 888 MCQs are `calculator: none`; all 56 `required` ones are "Use a graphing calculator to evaluate ∫…dx". 43 of 56 keyed A. Tagged to unrelated topics (1.1, 2.1, 3.3, 9.x, 10.x), which skews unit weights and mastery. The mock renders options in stored order (no `shuffleOptions` in `MockExamTaker.tsx:254`). Some are ambiguous, e.g. `\int sin(x^2)+2\,dx` has no parentheses (10.3, 4.3, 6.7). The 4 keys checked numerically are correct.
- Fix: write real calculator-active items (numerical derivatives and solving, graphs or tables of f′, accumulation in context, intersections); tag them to the right topics; shuffle options in mocks; make `content:check` fail when one stem template exceeds 20% of a part's pool or key-position skew exceeds 40%.

**R4-B3. Physics scoring notes are templated, contrary to the round 3 claim.**
- Problem: 36 of 64 typed Physics criteria have an "acceptable" note copied from the criterion text (other courses 0, normalised substring check). "Unacceptable" notes are word-swap negations: "the opposite", "same displacement", "positive slope -k", "49 N", "31 m". `physics-1/2.8.json` q11 accepts "50 N." for a spring constant (N/m), so a grader following the note rewards a wrong unit.
- Fix: rewrite every Physics note by hand from realistic student errors; add a `content:check` rule that flags notes that are substrings of the criterion.

### Major

**R4-M1. Ambiguous Physics key.** `physics-1-6.1-q08` (`physics-1/6.1.json`): masses move from 0.20 m to 0.40 m on a spinning rod, keyed "KE ×4 at fixed ω". An AP student will use conservation of angular momentum, giving D, "decreases by a factor of 4". Fix: state that a motor keeps ω constant, or rekey to the L-conserved case.

**R4-M2. Wrong rationale.** `calculus-bc-8.10-q06`: option D (8π) says it "omits the interval length", but 8π is π(4−2)²·2; omitting the length gives 12π. Option B's rationale is also off: 4π also drops the length. Fix: rewrite both rationales.

**R4-M3. FRQ stem gives away an answer.** `calculus-bc-7.8-q11`: the stem states "the amount is 92.5 liters at t=4", which is the answer to part (c); part (d) depends on it. Fix: delete that sentence.

**R4-M4. Stimulus contradicts its own table** (`desktop-report-0.png`). "Enzyme activity in two buffer conditions … at two pH values" over a three-row table (pH 6, 7, 8); option D's rationale says "all three pH values". Fix: "two" to "three"; add a check comparing a stated count with table rows.

**R4-M5. Typed FRQs do not test what their type should.**
- `physics-1-2.5-q14`: mathematical routines worth 10 points, but just F=ma → v → x with 6 kg and 24 N.
- `physics-1-2.8-q11`: filed as qualitative-quantitative translation but is F=−kx arithmetic with no qualitative claim to reconcile.
- `biology-8.3-q16`: analyze-data with no data set, just 35−12+4−9.
- `biology-6.2-q15`: fixes glucose in the design, then asks about a glucose-absent condition.
- `calculus-bc-10.14-q11`: calls e^x cos x "periodic" and awards (b), (c) and (d) for the same product.
- Fix: rewrite each typed FRQ against a released College Board FRQ of the same type.

**R4-M6. Too few stimulus items, and some are not needed.** Linked items: Bio 48/528 (9%), Physics 30/374, Psych 36/316, Calc 20/944. Physics sets are all size 3. `calculus-bc-s09` repeats its own stem. `physics-1-8.4-q13` does not need its stimulus. Fix: about 40% stimulus items for Bio and Psych; a check that stimulus-linked stems do not repeat the stimulus.

**R4-M7. Plan load is uneven and mock time is fixed.** Today is 184 minutes; Sat Oct 10 is 20 minutes (`desktop-plan.png`). `MINUTES_PER_MOCK_EXAM = 90` (`plan.ts:16`) labels every mock 90 minutes, but a full Bio mock is 180 and Psych 160. Fix: cap by minutes per day; derive mock minutes from `mockExamSpec`.

**R4-M8. Budget is spent on failed grades.** `frq-grades/route.ts:96` and `mock-exam-grading.ts:57` reserve before grading and never refund, including on `GraderConfigurationError` (503). The mock reserves one question at a time, so a mock can end up half graded. The 0016 backfill sets the window start to `now()`, extending windows for grades already up to 24 hours old. Fix: refund on failure (`used = used - 1`); reserve N for the whole mock up front.

**R4-M9. Keyboard UI is still shown on touch.** `mobile-practice.png` shows "Choose an answer with 1-4 or A-D, then press Enter." Fix: verify the `pointer-coarse` variant actually matches in the Pixel 7 project, and assert it in e2e.

### Minor

- **R4-m1.** Confusing unit-test report (R3-31 not fixed): "0/1 correct · 0 answered" on an all-unanswered test (`desktop-report-0.png`).
- **R4-m2.** Search copy: "1 matching cards" plural bug; every result titled "1.2 practice question" (`desktop-search.png`).
- **R4-m3.** FRQ part labels render on their own line above their text (`desktop-mock-in-progress.png`, `mobile-mock-in-progress.png`).
- **R4-m4.** Distractor padding and odd rationales remain (R3-28): `psychology-3.3-q03` option D padded prosopagnosia definition; `psychology-4.5-q04` option B rationale mentions unrelated "mere exposure"; Bio distractors trivially wrong ("mutates every ant", `biology-8.1-q02`); `biology-3.3-q03` key restates the stem.
- **R4-m5.** AAQ part (f) rubric awards applying an AP concept (`psychology-3.2-q11`); real AAQ part F asks whether the findings support or refute the hypothesis. Low confidence.
- **R4-m6.** Calc math formatting inconsistent: Unicode and bare carets outside math markup, "∫eˣ dx" (6.8-q04), "y'=x^2-1" (7.4-q08).
- **R4-m7.** Home is long and repetitive: mobile Home 3,429 px, 4 identical flashcard tiles plus 4 matching plan rows (`mobile-home.png`).
- **R4-m8.** Typed FRQ banks are thin: 4 per type, so 3-4 distinct mocks per course before repeats.
- **R4-m9.** Still 0 videos (`desktop-calc-topic.png`: "No video picked yet").

## 4. What raises each score below 9 to 9

- Code quality: B1, M8, and move the page index arithmetic (`mock-exam/page.tsx:124-142`) into `mock-exam-sections`.
- Readability: lint clean in CI, shown by a run log.
- Modularity: a single part-navigation module used by the routes and the page.
- Type safety: `partIndex` required in the submit schema; `examPlan` non-null for new mocks; legacy rows migrated.
- Tests: timer-expiry and duplicate-submit tests for B1; content-check rules for B2, B3, M4 and M6.
- Security and privacy: M8 refund and whole-mock reservation, with route tests.
- Performance: a measured p95 for the answer and submit routes.
- Accessibility: an axe run on desktop and mobile; M9.
- UI visual quality: m3, m7.
- UI design: collapse the Home flashcard tiles into one row; fix the report copy (m1).
- Navigation and IA: M7.
- Mobile: M9, plus an e2e check that the sticky bar does not cover the stimulus.
- Copy and content: B2, B3, M1-M6, m4, and a resample of 30 items with 0 defects.
- Exam fidelity: B2, M5, M6, and options shuffled in mocks.
- Feature completeness: videos, plus 6 or more typed FRQs per type.
- AI tutor and grading: B3, plus `grader-eval` in CI with a threshold and its report.
- Docs and ops: read and verify the migration rehearsal test; document B1's contract.
- Overall product: all blockers and majors above.

## 5. Round 3 re-verification (summary)

Fixed: R3-2, R3-4, R3-5 (no refund, M8), R3-7 (structure), R3-11, R3-12, R3-13, R3-16 (questions only), R3-17, R3-19, R3-22, R3-24, R3-26, R3-30. Partly: R3-1 (content weak, M5), R3-3 (M1), R3-8 (M6), R3-9 (M2, M3), R3-10 (B3), R3-14 (M7), R3-23, R3-33 (graded-FRQ shot has the header overlapping content). Not fixed: R3-21 (M9), R3-28 (m4), R3-29 (m9), R3-31 (m1). Not verified: R3-6, R3-18, R3-20, R3-25, R3-27, R3-32.

## 6. Unfinished checks

34 of 48 screenshots not viewed (flashcards, unit, me, mistakes, not-found and others); lint and axe not run; `PracticeItemShared.tsx`, `api-schemas.ts` detail, `migrations.test.ts`, `mock-bank-audit.ts` not read; decision 45 not re-read; CI not checked; Psych EBQ part labels and Bio long FRQ point split not fully checked against College Board rubrics.
