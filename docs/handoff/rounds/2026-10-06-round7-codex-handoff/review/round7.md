# AYC round 7 review (main 12b3490 against 68b9058), saved by the supervisor from the reviewer's message

## Verdict: BLOCK
App fixes hold (m4, m5, mobile Home, 0016/0017 note). Content: the Biology q01-q03 triad (R6-B2) was reworded again to pass the new rules; FRQ notes include correct answers listed as unacceptable; rules 16-23 catch only the old wording. Fresh sample 18/30 defective.
Supervisor additions after the review: CI on 12b3490 (run 37495041077) finished SUCCESS. Live grader eval on 12b3490 (gemini-3.8-flash, Vertex): 69/70 criteria exact (98.6%), 70/70 within one point.

## Scores (R7 / R6)
Code 8/7; Readability 8/7 (8 lines >120 incl. grader-eval.ts:101, promote.ts:83); Modularity 8/8; Type 8/8; Tests 6/6 (rules report 0 while templates exist); Security 8/8; Performance 8/8; Accessibility 7/7 (axe not run by reviewer); UI visual 8/7 (mock grader summary contradicts a 3/3 score); UI design 8/7; Navigation 8/7; Mobile 8/7 (Home ~1,419 CSS px); Copy and content 4/3; Exam fidelity 6/6 (22/40 Biology stimuli carry the same q01-q03 triad; Physics s01-s03 grab-bags); Features 8/8; AI tutor and grading 5/5; Docs and ops 7/7; Overall 6/6.

## Blockers
- **R7-B1 R6-B2 persists, reworded.** 22/40 Biology stimuli carry the same three items:
  - q01 "what was varied";
  - q02 the endpoint difference, with doubled, reversed and halved distractors;
  - q03 interpreting SD intervals, with the same four option frames ("Each SD gives the exact minimum and maximum...", "Different means prove the treatment caused...", "Replicate variation makes comparisons ... invalid").

  Rationale clauses repeat with the noun swapped:
  - "Replicate scatter affects confidence in <X>; it does not erase..." (21);
  - "The SDs summarize spread around the group means for <X>" (17);
  - "The assigned levels of <X> define the groups, and <Header> is the recorded outcome" (17);
  - "This doubles the endpoint difference for <Header>" (16);
  - "This reverses the subtraction order" (14).

  Item defects:
  - biology-1.3-q01 says "four experimental conditions" but s15 has 5 rows;
  - the biology-1.6-q03 rationale says SDs while s18 and option A use SE;
  - the biology-1.3-q03 key restates the stem;
  - capitalised headers mid-sentence ("Glucose released (µmol) is the recorded outcome").
- **R7-B2 Notes mislead the grader.**
  - biology-2.5-q10 row 2 lists a correct answer as unacceptable ("During endocytosis, the membrane folds around extracellular material and pinches off a vesicle."). The stem mentions secretion, but no part asks about it.
  - psychology-5.3-q10:
    - row 4's unacceptable note is a machine perturbation of the criterion ("...and explains it addresses multiple is associated with.");
    - row 4's acceptable note is the criterion verbatim;
    - row 2's unacceptable note (a factor from all three domains) is a correct answer.
  - biology-7.6-q10: the row 1 acceptable note was copied from another item ("...common ancestry of the organelle and bacteria"); the row 3-4 unacceptable notes append the correct statement.
  - Across Biology, 110 unacceptable notes in 78 FRQs carry the correct statement as a second sentence (8.3-q10 row 3).
  - 31 Psychology notes start lowercase (psychology-3.5-q10 row 4 is a fragment).
  - Fix: unacceptable notes hold only the wrong answer.

## Major
- **R7-M1 Psychology rationales templated and mismatched.**
  - "The recorded outcome was X; the study did not measure overall well-being" is attached to 16 options unrelated to well-being: 1.4-q13 B (hippocampal activity was measured), 2.3-q16 A, 2.6-q14 A, 3.4-q13, 3.7-q16.
  - "the outcome used to compare participants or conditions" appears 18 times.
  - "<Option> describes ...; the stem instead shows ..." is garbled in 2.2-q01 C and 2.1-q07 B/D.
- **R7-M2 Wrong numbers in distractor rationales.**
  - physics-1-2.7-q01 D: 100/0.30 = 333, not 33.
  - physics-1-8.4-q07 D: ½·1000·(6−2)² = 8.0×10³, not 4.0×10³.
  - calculus-bc-8.5-q01: the half region is 18 (option B), so the B and D rationales are wrong.
  - calculus-bc-8.1-q05 A: skipping the division gives 32/3, not 4/3.
  - 561 "This choice..." rationales remain in Calculus BC (the R6-M3 re-audit is incomplete).
- **R7-M3 Rules catch only the old wording (R6-M4).**
  - NOTE_FRAME_LABELS (scoring-note-template-rules.ts:30) lists only "I wrote", "In my work" and similar. 99.8% of Physics and 81% of Calculus unacceptable notes start "I <verb>" ("I used" 143, "I use" 101), all in the shape "I did X; the correct is Y".
  - identical-option-set needs exact text.
  - stripped-rationale reports 0 although one clause appears 21 times.
  - (Reviewer also flagged all 30 Psychology stimuli opening "A practice summary of a fictional ..."; SUPERVISOR: this disclosure is required by decision and exempt by design.)
- **R7-M4 CI** (SUPERVISOR: now green on 12b3490).

## Minor
- **R7-m1** physics-1-s01, s02 and s03 still append "Additional independent cases used by linked questions". The physics-1-2.2-q08 Case E does not need the table.
- **R7-m2** biology-8.7-q03 is still cued (the key is the only full phrase).
- **R7-m3** Absurd distractors: biology-7.1-q04 C "individuals after they have died"; the mobile-mock item D "Second messengers are converted into amino acids". The 7.1-q04 A rationale pastes the option text.
- **R7-m4** apps/web/src/lib/grading/index.ts:158-160: the mockGrade (dev stub) summary says "Add the rubric ideas your answer has not covered yet" at 3/3, and every row gets the same feedback.
- **R7-m5** biology-2.1-q10 "Lysosomes is sites of...". 13 Biology acceptable notes use an "I expect..." frame built from "Predicts" criteria.
- **R7-m6** Lines over 120 chars at grader-eval.ts:101 and promote.ts:83 (8 total).

## Sample (seed 20261007): 18/30 defective
- **Biology:** 7.1-q04, 2.2-q03 (options B and C are statements, not shapes), 2.5-q04 (key ignores the plateau; A and C are near-duplicates; stimulus not needed), 2.5-q10, 7.6-q10.
- **Calculus BC:**
  - 8.5-q01 and 8.1-q05.
  - 6.1-q01: hours are never stated.
  - 8.4-q19: says "sq units" when the stem asks for m².
  - 9.2-q09: rows 2 and 5 have near-duplicate notes.
- **Physics 1:** 2.7-q01, 8.4-q07, 2.2-q08.
- **Psychology:** 2.1-q07, 2.2-q01, 2.6-q14, 3.5-q10, 5.3-q10.

## To 9
- **Content:**
  - Rewrite the Biology triad in the 22 sets.
  - Rewrite the 16 Psychology well-being rationales.
  - Make unacceptable notes wrong-answer-only.
  - Fix 2.5-q10, 7.6-q10 and 5.3-q10, plus the numeric rationales.
  - Re-audit all 561 "This choice" rationales.
  - Re-run grader-eval and commit the result.
  - Get a fresh 30-item sample down to 0 defects.
- **Tests:**
  - Generalise the frame rule to any shared opening above 15%.
  - Compare option and rationale skeletons after removing nouns and numbers.
  - Add fixtures from the R7 items.
- **Code:** the mockGrade summary and the long lines.
- **Accessibility and performance:** a linked axe run and a latency run.
