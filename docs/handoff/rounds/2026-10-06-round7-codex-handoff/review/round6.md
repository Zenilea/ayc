# AYC round 6 review (main 68b9058 against fb087d1), saved by the supervisor from the reviewer's message

## Verdict: BLOCK
Flow fixes hold (B1, M3, minSets, grade failure path). Content: Biology/Psychology templating was reworded to pass the new rules, not removed; 145 of 246 Calculus FRQs have machine-made scoring notes that the grader reads. 13 of 30 sampled items defective.

## Scores (R6 / R5)
Code quality 7/6; Readability 7/7 (73 raw lines >120 chars in non-test ts/tsx); Modularity 8/7; Type safety 8/8; Tests 6/6 (content-check 0 while B1/B2/M1/M2 exist; CI not shown green); Security 8/8; Performance 8/7; Accessibility 7/6 (axe not run by reviewer); UI visual 7/7 (report shows template text "dna template amount", "measured Reducing sugar"); UI design 7/7 (mobile course cards wrap "AP Calculus BC" awkwardly); Navigation 7/7 (plan day mixes Units 1-3 with no "revisit" label); Mobile 7/6 (Home ~2,150 CSS px); Copy and content 3/4; Exam fidelity 6/6 (20/40 Bio stimuli one dose-response frame); Features 8/8; AI tutor and grading 5/6 (perturbed criteria as notes in 145 Calc FRQs, copied notes in 81 Bio FRQs); Docs and ops 7/7 (CI red on last runs); Overall 6/6.

## Blockers
- **R6-B1 Calculus FRQ notes machine-made.** 145/246 Calc FRQs: unacceptable notes start "I wrote ..." and are small perturbations of the criterion ("I wrote setting q_avg=(1/3) integral from 0 to 3 of (t²3)dt", calculus-bc-8.1-q09; 7.9-q10 "...1-P/20001...", "level of minimum growth", "the negative population approaches..."); acceptable notes are "In my work, <criterion>". 1.2-q10 and 1.9-q09 share notes ("I wrote Estimates 4."). fb087d1 had 327 such lines, 68b9058 has 316. Fix: real student errors per part; a rule rejecting notes within small edit distance of the criterion or starting with the frames "I wrote" / "In my work".
- **R6-B2 R5-B3 disguised.** 20/40 Biology stimuli share one frame ("Five independent ... at each X; values are mean ± SD", first row dose 0, four rows; 33/40 tables have four rows). 19 set items have the same four options word for word with a reworded stem; key always "The mean ± SD intervals do not overlap, supporting a difference in these samples", all at q03 (biology-1.1-q03, 1.2-q03, 1.3-q03, 1.4-q03, 1.6-q03, 1.7-q03, ...). 17 items use the rationale "... are the experimental units, not the factor investigators manipulated". 85 rationales paste the stimulus title, defeating rule 11; students see it (desktop-report-1: "In the dna template amount and rna synthesis experiment", "measured Reducing sugar produced (mg)"). Report q2 and q4 are the same "what was manipulated" question. Fix: per-set skill mix and distractors; rules for identical option sets and title-normalised rationales.

## Major
- **R6-M1 copied FRQ notes.** 81/156 Biology FRQs reuse one unacceptable note across rubric rows (biology-8.3-q10 the same note on all 4 rows "Births and deaths alone determine...", and row 4 has no prompt part behind it); 48 Bio notes shared across items (1.2-q09/q10). psychology-1.1-q09 row 3 note "A correlation must be close to 1.0 to count as an association" is unrelated to the shyness study; row 2 compares "fraternal twins ... than the fraternal twins". 10 Psychology FRQs have duplicated notes. Fix: per-row notes; within-item duplicate check.
- **R6-M2 R5-M7 not fixed.** 17 Psychology sets offer the same option list (randomized experiment / case study / survey / cross-sectional); 198 rationales contain the stimulus title, top one 25 times ("General well-being is a broad construct; the <T> study used..."); psychology-4.1-q15 asks for a "design element" with key "A randomized vignette experiment" (circular).
- **R6-M3 Calculus MCQ errors.** 8.9-q04 rationale A says integrating 2x gives 2π but π∫₀¹2x dx = π. 7.5-q03 rationale B ("final slope twice") wrong: slope 4 twice gives 11; 7 is slope 2 twice and also exact y(2) for y = x²+3; rationale C ("average slope") gives 7, not 4. 5.6-q04 option C "concave down when x>1" is true, two defensible answers. Re-audit every "This choice ..." rationale.
- **R6-M4** content-check rules tuned to pass: 0 findings while B1, B2, M1, M2 exist; Psychology longest-option exactly 25.0%. Fix: fixtures from these real items.
- **R6-M5** CI not shown green: runs 37452632076, 37452186552 failed (full-mock-exam.spec.ts:52); 37462116334 for 68b9058 was in progress.

## Minor
- **R6-m1** biology-s18 body says mean ± SE, header says ± SD.
- **R6-m2** 17 Biology rationales lowercase "dna"/"rna" (biology-1.6-q01); 13 "measured <Capitalised>" mid-sentence.
- **R6-m3** 0017 updates every grade budget row, not only those 0016 backfilled; on a DB that ran 0016 earlier and rolled over, it moves window start back into the previous window. Scope it, or document that production has not applied 0016.
- **R6-m4** apps/web/src/lib/tutor/tools.ts:313-321 catch refunds whenever reservedAt is set; if code after saveFrqGrade throws, a saved grade is refunded. Clear reservedAt after the save.
- **R6-m5** desktop-plan: Oct 13 shows Biology 1.x, 2.x, 3.x on one day; Oct 11 Calc "Applying the Power Rule" after 1.3; revisit items unlabelled.
- **R6-m6** psychology-3.5-q07 key restates the stem; biology-8.5-q03 fragment stem ("What pattern?"); biology-8.7-q03 key the only full phrase (cued); biology-6.1-q06 distractor D "Eukaryotes lack chromosomes" absurd.
- **R6-m7** physics-1-s13 table of prose rows not needed by the item; physics-1-s18 grab-bag of unrelated runs.
- **R6-m8** physics-1-7.2-q10 mixes plain-text "T = 2 pi sqrt(L/g)" with LaTeX; part (c) split into two redundant points.

## Sample (seed 20261006, stratified): 13/30 defective
Bio 8.5-q03, 8.7-q03, 4.2-q01, 8.3-q10; Calc 5.6-q04, 7.5-q03, 8.9-q04, 7.9-q10, 8.1-q09; Psych 2.3-q15, 4.1-q15, 3.5-q07, 1.1-q09.

## To 9
Content/fidelity/grading: B1, B2, M1-M3, a fresh 30-item sample with 0 defects, grader-eval re-run on corrected notes and committed. Tests: rules for identical option sets, title-normalised rationales, notes near-copying their criterion, duplicate notes within an item, with fixtures from these real defects; CI green. Code: m3, m4. Readability: wrap or extract the 73 long lines. Modularity/types: scoring-note shape checks in a typed schema. Perf/a11y: reproducible latency run and readable axe output linked from docs. UI: remove template copy from the report; fix mobile course-card wrap. Navigation: label revisit items, keep new topics in unit order. Mobile: Home ~1,400 CSS px. Docs/ops: green CI on 68b9058+, note on whether production applied 0016.
