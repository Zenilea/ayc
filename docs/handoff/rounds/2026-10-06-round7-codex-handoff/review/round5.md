# AYC round 5 review (fb087d1 against de8e0ba), saved by the supervisor from the reviewer's message

## Verdict: BLOCK

R5-B1 Calc mock loses Part B when the student was on question 14 or later; R5-B2 AAQ notes copied between studies credit wrong answers; R5-B3 Biology sets are a machine template; keyboard hint visible on the Pixel 7 screenshot.

## Scores (R5 / R4)

| Dimension | R5 | R4 | Evidence |
|---|---|---|---|
| Code quality | 6 | 6 | Server part CAS good; R5-B1; no refund in tutor grade tool (R5-M3) |
| Readability | 7 | 7 | lint exit 0; largest files 449/429/415/406 lines; 104 lines over 120 chars |
| Modularity | 7 | 7 | sections, policy and quality-config split; policy minSets unused in mock building (R5-M5) |
| Type safety | 8 | 7 | partIndex required; typecheck 0; submit response schema all-optional (api-schemas.ts:83-87) |
| Tests | 6 | 6 | web 367, db 63, content 59, content-check 0; e2e never leaves question 1 so R5-B1 untested; content-check passes B2/B3 |
| Security and privacy | 8 | 8 | refund window-safe; keys stripped; tutor grade tool never refunds; no secret grep run (thin) |
| Performance | 7 | 7 | thin: latency script not run by reviewer |
| Accessibility | 6 | 6 | thin: axe not run by reviewer; hint shown on touch screenshot |
| UI visual quality | 7 | 6 | Home collapsed, search tidy; sticky bar covers option D in mobile-mock-in-progress (maybe capture artifact) |
| UI design | 7 | 6 | one flashcard summary; "0 missed questions due" next to "Mistake notebook (31)" |
| Navigation and IA | 7 | 6 | days at most 90 minutes; mock minutes from spec; plan topic order jumps units |
| Mobile | 6 | 6 | Home ~2,051 CSS px; hint shown |
| Copy and content | 4 | 4 | B2, B3, M1, M4, M7; Biology has 362 wrong-answer rationales each used 3+ times |
| Exam fidelity | 6 | 6 | rubric totals right, AAQ (f) right; Calc constants made up, some need no calculator; mocks not guaranteed sets |
| Feature completeness | 8 | 7 | 6 per type everywhere; mocks 6/4/6/4; videos out of scope |
| AI tutor and grading | 6 | 6 | Physics notes specific; AAQ notes credit wrong answers; graded feedback generic (thin, stub grader) |
| Docs and ops | 7 | 7 | 0016 edited in place; screenshot seed fails with 400 |
| Overall product | 6 | 6 | server sound; client loses parts; content undermines rehearsal and grading |

## Findings

### Blockers
- **R5-B1.** MockExamTaker.tsx:61-62, 86-91, 229: `active` and `activeFrq` are never reset between parts. There is no `key` on the component (mock-exam/page.tsx:158), so `router.refresh()` keeps the state. In Calc Part B (13 questions), an index of 14 or more shows "No questions are available", and the clock still auto-submits Part B. Section II Part B starts on question 2 of 4. Fix: `key={exam.id}:{partIndex}` or reset the indexes in the partIndex effect, plus an e2e that moves to the last question before continuing.
- **R5-B2.** psychology-2.5-q16 and psychology-1.2-q18 (both randomized experiments) have acceptable notes copied from other studies: "The team observed a relationship without assigning participants to a condition", "The recorded heart rate during the final minute served as the measure" (no heart rate in either stem), and "Students assented after guardians received..." (72 adults). Fix: author the notes per study.
- **R5-B3.** 23 of 40 Biology stimuli are "control / low / medium / high treatment" tables. 23 stems ask which condition "serves as the baseline" and 24 ask for the "pattern". The top wrong-answer rationales repeat 69, 69, 60 and 42 times. The water stimulus in mobile-practice.png labels cooling intervals as "treatments", and its stem asks about "temperature rise (°C)", which the table does not contain. label-table-stimulus reported 0. Fix: rewrite the 23 sets with real independent variables, replicates and error, and tighten the check.

### Major
- **R5-M1.** psychology-3.4-q12: B and D are both correct. D's rationale ("did not compare separate age groups") is false for s26 (children aged 4-7).
- **R5-M2.** Keyboard hint visible on Pixel 7 (mobile-practice.png). SUPERVISOR NOTE: a capture artifact. Playwright's fullPage screenshot resets touch emulation. The computed style is `display: none` before capture and `block` after, on both dev and production builds. The harness now captures with a tall viewport instead.
- **R5-M3.** tutor/tools.ts:282-330: `grade_frq` reserves budget, and its catch block returns without a refund.
- **R5-M4.** Calc calculator items:
  - 24 of 60 use reverse-engineered constants (`1.85321103t` in s93, `0.52358832cos(x^2)` in 8.4-q19).
  - Centered-difference items need no calculator, and 2.3-q12 and 3.5-q12 are clones.
  - 18 of 60 are in Unit 8 and none in Unit 1.
  - 9.8-q13 option C's rationale implies 0.800 but the option shows 1.262; A and B are off by rounding (1.639 and 2.250).
  - 9.3-q11 uses the template rationale "numerical setup gives X, not Y" three times.
- **R5-M5.** pickMcqPart ignores `minSets` (checked only in mock-bank-audit.ts:100), so a mock can have 0 sets.
- **R5-M6.** Screenshot seed submit returns 400 (no partIndex), so there is no report screenshot. SUPERVISOR: harness fixed.
- **R5-M7.** Psychology sets reuse the same 4 stems; wrong-answer rationales repeat 18 times each and give the answer away ("opposite to the one described", s26 set).

### Minor
- **R5-m1.** 0016 edited in place instead of a new 0017.
- **R5-m2.** mock-exam-grading.ts:108-118: if the refund or the save throws, the grade stays pending.
- **R5-m3.** On part expiry the next part's deadline starts at Date.now() (db mock-exams.ts:175), so a student returning a day later gets a fresh timer.
- **R5-m4.** plan.ts:139-145: the push-forward loop has no upper bound and no exam-date guard.
- **R5-m5.** "0 missed questions due" next to "Mistake notebook (31)" (mobile-home.png).
- **R5-m6.** Shallow FRQ parts: biology-5.3-q17 is arithmetic with no chi-square; calculus-bc-10.12-q12 (d) gives 3 points for restating (a).
- **R5-m7.** Search shows "molecules...." (four dots) and a snippet starting mid-word "...er pieces" (desktop-search.png).
- **R5-m8.** The key is the uniquely longest option in 28.8% of Biology and 28.2% of Psychology items.
- **R5-m9.** Plan topics jump between units (Unit 2, then 1, then 3) (desktop-plan.png, thin).

## What raises each sub-9 to 9 (reviewer)
- **Code quality:** B1, M3, m2.
- **Readability:** no non-string lines over 120 characters.
- **Modularity:** minSets enforced through the policy.
- **Tests:** a part-switch e2e from the last question; checks for B2 and B3.
- **Security:** M3 with a route test; a recorded secret grep.
- **Performance:** a latency report in the repo.
- **Accessibility:** M2, plus readable axe output.
- **UI visual quality:** the sticky bar never covers options.
- **UI design and Mobile:** m5 and M2.
- **Navigation and IA:** unit order in the plan; m4.
- **Content and exam fidelity:** B2, B3, M1, M4, M5 and M7, then a fresh 30-item sample with 0 defects.
- **AI grading:** B2, plus the grader-eval result committed.
- **Docs and ops:** a new migration instead of the edit; M6; CI checked.
